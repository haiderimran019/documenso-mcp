#!/usr/bin/env node
/**
 * Hosted mode: MCP over Streamable HTTP, stateless (a fresh server + transport per request).
 *
 * Each caller sends their own Documenso token in the `X-Documenso-Token` header. The token is
 * used for that one request only: it is never stored, logged or echoed back.
 * Optional `X-Documenso-Base-URL` selects a self-hosted Documenso, but only one on the
 * ALLOWED_DOCUMENSO_BASE_URLS list (so the server can't be used to reach arbitrary URLs).
 * Tools that touch the local filesystem (create-from-PDF, download) are disabled here.
 */
import { pathToFileURL } from 'node:url';
import type { NextFunction, Request, Response } from 'express';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { rateLimit } from 'express-rate-limit';
import { ConfigError, DEFAULT_BASE_URL, normaliseBaseUrl } from './config.js';
import { createClient, createServer } from './server.js';
import { VERSION } from './version.js';

export interface HttpOptions {
  /** Interface to bind. 127.0.0.1 locally; 0.0.0.0 in a container. */
  host: string;
  port: number;
  /** Host header allowlist (DNS-rebinding protection). Required when binding to 0.0.0.0. */
  allowedHosts?: string[];
  /** Browser origins allowed by CORS. Empty = no browser access (MCP clients don't need it). */
  allowedOrigins: string[];
  /** Documenso API base URLs callers may select with X-Documenso-Base-URL. */
  allowedBaseUrls: string[];
  /** Requests per minute per client IP on /mcp. */
  rateLimitPerMinute: number;
  /** Express "trust proxy" setting, so per-IP limits see the real client behind a proxy. */
  trustProxy: string | number | boolean;
  /** Max JSON body size. */
  jsonLimit: string;
}

const list = (v: string | undefined): string[] =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function optionsFromEnv(env: NodeJS.ProcessEnv = process.env): HttpOptions {
  const trust = env.TRUST_PROXY?.trim();
  return {
    host: env.HOST?.trim() || '127.0.0.1',
    port: Number(env.PORT) || 8080,
    allowedHosts: env.ALLOWED_HOSTS ? list(env.ALLOWED_HOSTS) : undefined,
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    allowedBaseUrls: [DEFAULT_BASE_URL, ...list(env.ALLOWED_DOCUMENSO_BASE_URLS)].map((u) =>
      normaliseBaseUrl(u),
    ),
    rateLimitPerMinute: Number(env.RATE_LIMIT_PER_MINUTE) || 60,
    trustProxy:
      trust === undefined || trust === ''
        ? false
        : /^\d+$/.test(trust)
          ? Number(trust)
          : trust === 'true'
            ? true
            : trust,
    jsonLimit: env.JSON_LIMIT?.trim() || '1mb',
  };
}

function rpcError(res: Response, status: number, message: string): void {
  res.status(status).json({ jsonrpc: '2.0', error: { code: -32000, message }, id: null });
}

const CORS_HEADERS = [
  'Content-Type',
  'Accept',
  'Mcp-Protocol-Version',
  'Mcp-Session-Id',
  'Last-Event-ID',
  'X-Documenso-Token',
  'X-Documenso-Base-URL',
].join(', ');

export function createHttpApp(opts: HttpOptions) {
  const app = createMcpExpressApp({
    host: opts.host,
    allowedHosts: opts.allowedHosts,
    // SDK Origin check by hostname (an empty list refuses every browser origin); the CORS
    // middleware below then requires an exact origin match (scheme + host + port).
    allowedOrigins: opts.allowedOrigins.map((o) => new URL(o).hostname),
    jsonLimit: opts.jsonLimit,
  });
  app.disable('x-powered-by');
  app.set('trust proxy', opts.trustProxy);

  // Locked-down CORS: only listed origins; requests from any other browser origin are refused.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (!origin) return next(); // non-browser MCP clients
    if (!opts.allowedOrigins.includes(origin)) return rpcError(res, 403, 'Origin not allowed');
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST, GET, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', CORS_HEADERS);
      res.setHeader('Access-Control-Max-Age', '600');
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', name: 'documenso-mcp', version: VERSION, mode: 'hosted' });
  });

  const limiter = rateLimit({
    windowMs: 60_000,
    limit: opts.rateLimitPerMinute,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => rpcError(res, 429, 'Too many requests. Slow down and retry shortly.'),
  });

  app.post('/mcp', limiter, async (req: Request, res: Response) => {
    const token = req.get('x-documenso-token')?.trim();
    if (!token) {
      return rpcError(
        res,
        401,
        'Missing X-Documenso-Token header. Send your Documenso API token in it (Team Settings > API Tokens).',
      );
    }

    let baseUrl = DEFAULT_BASE_URL;
    const requested = req.get('x-documenso-base-url')?.trim();
    if (requested) {
      try {
        baseUrl = normaliseBaseUrl(requested);
      } catch (e) {
        return rpcError(
          res,
          400,
          e instanceof ConfigError ? e.message : 'Invalid X-Documenso-Base-URL',
        );
      }
      if (!opts.allowedBaseUrls.includes(baseUrl)) {
        return rpcError(
          res,
          400,
          'This X-Documenso-Base-URL is not allowed on this server. Ask its operator to add it to ALLOWED_DOCUMENSO_BASE_URLS, or run the server yourself.',
        );
      }
    }

    const server = createServer({ client: createClient(token, baseUrl), mode: 'hosted' });
    const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      // Deliberately no details: errors could include request data.
      console.error('documenso-mcp: error handling an MCP request');
      if (!res.headersSent) rpcError(res, 500, 'Internal server error');
    }
  });

  // Stateless server: no SSE stream or session to resume or delete.
  app.all('/mcp', (_req, res) => {
    res.setHeader('Allow', 'POST');
    rpcError(res, 405, 'Method not allowed. This server is stateless: use POST.');
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found. MCP endpoint: POST /mcp; health: GET /health' });
  });

  // Body-parser errors (too large / bad JSON) without echoing request content.
  app.use(
    (
      err: { status?: number; type?: string },
      _req: Request,
      res: Response,
      _next: NextFunction,
    ) => {
      if (err.type === 'entity.too.large') return rpcError(res, 413, 'Request body too large');
      if (err.status === 400) return rpcError(res, 400, 'Invalid JSON body');
      console.error('documenso-mcp: unexpected HTTP error');
      rpcError(res, 500, 'Internal server error');
    },
  );

  return app;
}

async function main(): Promise<void> {
  let opts: HttpOptions;
  try {
    opts = optionsFromEnv();
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
  const app = createHttpApp(opts);
  const server = app.listen(opts.port, opts.host, () => {
    console.error(
      `documenso-mcp ${VERSION} (hosted, unofficial) listening on http://${opts.host}:${opts.port}/mcp`,
    );
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createHttpApp, optionsFromEnv, type HttpOptions } from '../../src/http.js';

const TOKEN = 'api_secret_test_token_123';

function app(overrides: Partial<HttpOptions> = {}) {
  return createHttpApp({ ...optionsFromEnv({}), ...overrides });
}

const ACCEPT = 'application/json, text/event-stream';

function rpc(method: string, params: unknown = {}, id = 1) {
  return { jsonrpc: '2.0', id, method, params };
}

/** Streamable HTTP may answer as SSE; pull the JSON-RPC message out either way. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- loosely-typed JSON-RPC reply in tests
type Rpc = { result?: any; error?: any };
function parse(res: request.Response): Rpc {
  if (res.headers['content-type']?.includes('text/event-stream')) {
    const line = res.text.split('\n').find((l) => l.startsWith('data: '));
    return JSON.parse(line!.slice(6));
  }
  return res.body;
}

afterEach(() => vi.unstubAllGlobals());

describe('hosted HTTP server', () => {
  it('GET /health works without a token', async () => {
    const res = await request(app()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', mode: 'hosted' });
  });

  it('401 when X-Documenso-Token is missing', async () => {
    const res = await request(app()).post('/mcp').set('Accept', ACCEPT).send(rpc('tools/list'));
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/X-Documenso-Token/);
  });

  it('lists tools with a token, without contacting Documenso', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const res = await request(app())
      .post('/mcp')
      .set('Accept', ACCEPT)
      .set('X-Documenso-Token', TOKEN)
      .send(rpc('tools/list'));
    expect(res.status).toBe(200);
    const names = parse(res).result.tools.map((t: { name: string }) => t.name);
    expect(names).toHaveLength(7);
    expect(names).toContain('documenso_download_signed');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.text).not.toContain(TOKEN);
  });

  it('passes the token to Documenso and never echoes it', async () => {
    const fetchSpy = vi.fn(
      async () => new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const res = await request(app())
      .post('/mcp')
      .set('Accept', ACCEPT)
      .set('X-Documenso-Token', TOKEN)
      .send(rpc('tools/call', { name: 'documenso_list_envelopes', arguments: {} }));
    const msg = parse(res);
    expect(msg.result.isError).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toMatch(/^https:\/\/app\.documenso\.com\/api\/v2\/envelope/);
    expect(new Headers(init.headers).get('authorization')).toBe(TOKEN);
    expect(res.text).not.toContain(TOKEN);
  });

  it('download and create-from-PDF are disabled in hosted mode', async () => {
    vi.stubGlobal('fetch', vi.fn());
    for (const [name, args] of [
      ['documenso_download_signed', { envelopeId: 'envelope_x' }],
      [
        'documenso_create_from_pdf',
        { filePath: '/etc/hosts.pdf', title: 'x', recipients: [{ email: 'a@b.co', name: 'A' }] },
      ],
    ] as const) {
      const res = await request(app())
        .post('/mcp')
        .set('Accept', ACCEPT)
        .set('X-Documenso-Token', TOKEN)
        .send(rpc('tools/call', { name, arguments: args }));
      const msg = parse(res);
      expect(msg.result.isError).toBe(true);
      expect(msg.result.content[0].text).toMatch(/hosted/i);
    }
  });

  it('refuses a base URL that is not on the allowlist (no SSRF)', async () => {
    const res = await request(app())
      .post('/mcp')
      .set('Accept', ACCEPT)
      .set('X-Documenso-Token', TOKEN)
      .set('X-Documenso-Base-URL', 'http://169.254.169.254/latest')
      .send(rpc('tools/list'));
    expect(res.status).toBe(400);
  });

  it('accepts an allowlisted self-hosted base URL', async () => {
    const fetchSpy = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ data: [], count: 0, currentPage: 1, perPage: 10, totalPages: 0 }),
        ),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const a = createHttpApp(
      optionsFromEnv({ ALLOWED_DOCUMENSO_BASE_URLS: 'https://sign.example.com/api/v2/' }),
    );
    const res = await request(a)
      .post('/mcp')
      .set('Accept', ACCEPT)
      .set('X-Documenso-Token', TOKEN)
      .set('X-Documenso-Base-URL', 'https://sign.example.com/api/v2')
      .send(rpc('tools/call', { name: 'documenso_list_envelopes', arguments: {} }));
    expect(parse(res).result.isError).toBeFalsy();
    expect(String((fetchSpy.mock.calls[0] as unknown[])[0])).toMatch(
      /^https:\/\/sign\.example\.com\/api\/v2\//,
    );
  });

  it('CORS: refuses unknown browser origins, answers preflight for allowed ones', async () => {
    const denied = await request(app())
      .post('/mcp')
      .set('Origin', 'https://evil.example')
      .set('X-Documenso-Token', TOKEN)
      .send(rpc('tools/list'));
    expect(denied.status).toBe(403);

    const a = app({ allowedOrigins: ['https://ok.example'] });
    const pre = await request(a).options('/mcp').set('Origin', 'https://ok.example');
    expect(pre.status).toBe(204);
    expect(pre.headers['access-control-allow-origin']).toBe('https://ok.example');
    expect(pre.headers['access-control-allow-headers']).toMatch(/X-Documenso-Token/);
  });

  it('GET /mcp is 405 (stateless)', async () => {
    const res = await request(app()).get('/mcp').set('X-Documenso-Token', TOKEN);
    expect(res.status).toBe(405);
  });

  it('rejects oversized bodies with 413', async () => {
    const res = await request(app({ jsonLimit: '1kb' }))
      .post('/mcp')
      .set('Accept', ACCEPT)
      .set('X-Documenso-Token', TOKEN)
      .send(rpc('tools/list', { pad: 'x'.repeat(5000) }));
    expect(res.status).toBe(413);
  });

  it('rate-limits per IP with 429', async () => {
    const a = app({ rateLimitPerMinute: 2 });
    const send = () =>
      request(a)
        .post('/mcp')
        .set('Accept', ACCEPT)
        .set('X-Documenso-Token', TOKEN)
        .send(rpc('tools/list'));
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(429);
  });

  it('refuses unexpected Host headers (DNS rebinding) when bound to localhost', async () => {
    const res = await request(app()).get('/health').set('Host', 'attacker.example');
    expect(res.status).toBe(403);
  });
});

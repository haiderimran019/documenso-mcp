import { z } from 'zod';
import {
  CreatedEnvelopeSchema,
  DistributeResultSchema,
  EnvelopeListSchema,
  EnvelopeSchema,
  ErrorBodySchema,
  SuccessSchema,
  UseEnvelopeResultSchema,
  type DistributeResult,
  type Envelope,
  type EnvelopeList,
  type EnvelopeStatus,
  type EnvelopeType,
  type UseEnvelopeResult,
} from './schemas.js';

export * from './schemas.js';

export const DEFAULT_TIMEOUT_MS = 30_000;

export type DocumensoErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'BAD_REQUEST'
  | 'SERVER_ERROR'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'INVALID_RESPONSE'
  | 'HTTP_ERROR';

/** An error from the Documenso API. Never contains the API token. */
export class DocumensoError extends Error {
  override name = 'DocumensoError';
  constructor(
    message: string,
    readonly status: number,
    readonly code: DocumensoErrorCode,
  ) {
    super(message);
  }
}

export interface DocumensoClientOptions {
  apiToken: string;
  baseUrl: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

export interface ListEnvelopesParams {
  page?: number;
  perPage?: number;
  status?: EnvelopeStatus;
  type?: EnvelopeType;
  query?: string;
}

export interface UploadFile {
  name: string;
  data: Uint8Array;
  contentType?: string;
}

/** The subset of the client the tools depend on; makes mocking easy. */
export interface DocumensoApi {
  listEnvelopes(params?: ListEnvelopesParams): Promise<EnvelopeList>;
  getEnvelope(envelopeId: string): Promise<Envelope>;
  createEnvelope(payload: Record<string, unknown>, files: UploadFile[]): Promise<{ id: string }>;
  useTemplate(payload: Record<string, unknown>): Promise<UseEnvelopeResult>;
  distributeEnvelope(envelopeId: string): Promise<DistributeResult>;
  downloadEnvelopeItem(
    envelopeItemId: string,
    version?: 'original' | 'signed' | 'pending',
  ): Promise<Uint8Array>;
  deleteEnvelope(envelopeId: string): Promise<{ success: boolean }>;
  cancelEnvelope(envelopeId: string, reason?: string): Promise<{ success: boolean }>;
}

type Body = { kind: 'json'; value: unknown } | { kind: 'form'; value: FormData };

interface RequestOptions {
  query?: Record<string, string | number | undefined>;
  body?: Body;
}

export class DocumensoClient implements DocumensoApi {
  readonly #token: string;
  readonly #baseUrl: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof globalThis.fetch;

  constructor(options: DocumensoClientOptions) {
    if (!options.apiToken) throw new Error('A Documenso API token is required.');
    this.#token = options.apiToken;
    this.#baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  get baseUrl(): string {
    return this.#baseUrl;
  }

  /** Keeps the token out of anything we surface, even if a server echoes it back. */
  #redact(text: string): string {
    return this.#token ? text.split(this.#token).join('[redacted]') : text;
  }

  /** Sends a request and reads its body with `read`. The timeout covers both steps. */
  async #send<T>(
    method: 'GET' | 'POST',
    path: string,
    opts: RequestOptions,
    read: (res: Response) => Promise<T>,
  ): Promise<T> {
    const url = new URL(this.#baseUrl + path);
    for (const [key, value] of Object.entries(opts.query ?? {})) {
      if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
    }

    const headers: Record<string, string> = {
      Authorization: this.#token, // raw token, no "Bearer" prefix (Documenso API v2)
      Accept: 'application/json',
    };
    let body: RequestInit['body'];
    if (opts.body?.kind === 'json') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body.value);
    } else if (opts.body?.kind === 'form') {
      body = opts.body.value; // fetch sets the multipart boundary itself
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    try {
      const res = await this.#fetch(url, { method, headers, body, signal: controller.signal });
      if (!res.ok) throw await this.#toError(res, method, path);
      return await read(res);
    } catch (err) {
      if (err instanceof DocumensoError) throw err;
      if (controller.signal.aborted) {
        throw new DocumensoError(
          `Documenso did not respond within ${this.#timeoutMs / 1000} seconds (${method} ${path}). ` +
            'Check that DOCUMENSO_BASE_URL is right and the server is up.',
          0,
          'TIMEOUT',
        );
      }
      const reason = err instanceof Error ? err.message : String(err);
      throw new DocumensoError(
        `Could not reach Documenso at ${this.#baseUrl}: ${this.#redact(reason)}. ` +
          'Check DOCUMENSO_BASE_URL and your network.',
        0,
        'NETWORK',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async #toError(res: Response, method: string, path: string): Promise<DocumensoError> {
    let detail = '';
    try {
      const text = await res.text();
      try {
        const parsed = ErrorBodySchema.safeParse(JSON.parse(text));
        detail = parsed.success ? (parsed.data.message ?? '') : '';
      } catch {
        // A web page here means the URL is wrong; its HTML would only be noise.
        detail = text.trimStart().startsWith('<') ? '' : text.slice(0, 300);
      }
    } catch {
      // ignore unreadable bodies
    }
    detail = this.#redact(detail.trim());
    const suffix = detail ? ` Documenso said: ${detail}` : '';

    switch (res.status) {
      case 401:
        return new DocumensoError(
          'Documenso rejected the API token (401): it is wrong, expired or was deleted. ' +
            'Create a new one under Team Settings > API Tokens.' +
            suffix,
          401,
          'UNAUTHORIZED',
        );
      case 403:
        return new DocumensoError(
          `This API token is not allowed to do that (403).${suffix}`,
          403,
          'FORBIDDEN',
        );
      case 404:
        return new DocumensoError(
          `Not found (404) for ${method} ${path}. Check the id, and that DOCUMENSO_BASE_URL ends with /api/v2.${suffix}`,
          404,
          'NOT_FOUND',
        );
      case 429:
        return new DocumensoError(
          `Documenso rate limit hit (429). Wait a minute and try again.${suffix}`,
          429,
          'RATE_LIMITED',
        );
      default:
        if (res.status >= 500) {
          return new DocumensoError(
            `Documenso had a server error (${res.status}).${suffix}`,
            res.status,
            'SERVER_ERROR',
          );
        }
        if (res.status === 400) {
          return new DocumensoError(
            `Documenso rejected the request (400).${suffix}`,
            400,
            'BAD_REQUEST',
          );
        }
        return new DocumensoError(
          `Documenso returned HTTP ${res.status}.${suffix}`,
          res.status,
          'HTTP_ERROR',
        );
    }
  }

  async #json<S extends z.ZodType>(
    schema: S,
    method: 'GET' | 'POST',
    path: string,
    opts: RequestOptions = {},
  ): Promise<z.infer<S>> {
    const { status, text } = await this.#send(method, path, opts, async (res) => ({
      status: res.status,
      text: await res.text(),
    }));
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new DocumensoError(
        `Documenso sent a response that is not JSON for ${method} ${path}. ` +
          'Is DOCUMENSO_BASE_URL pointing at the API (it should end with /api/v2)?',
        status,
        'INVALID_RESPONSE',
      );
    }
    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; ');
      throw new DocumensoError(
        `Documenso's response for ${method} ${path} had an unexpected shape (${issues}). ` +
          'The API may have changed; please report this.',
        status,
        'INVALID_RESPONSE',
      );
    }
    return parsed.data;
  }

  listEnvelopes(params: ListEnvelopesParams = {}): Promise<EnvelopeList> {
    return this.#json(EnvelopeListSchema, 'GET', '/envelope', {
      query: {
        page: params.page,
        perPage: params.perPage === undefined ? undefined : Math.min(params.perPage, 100),
        status: params.status,
        type: params.type,
        query: params.query,
        orderByColumn: 'createdAt',
        orderByDirection: 'desc',
      },
    });
  }

  getEnvelope(envelopeId: string): Promise<Envelope> {
    return this.#json(EnvelopeSchema, 'GET', `/envelope/${encodeURIComponent(envelopeId)}`);
  }

  createEnvelope(payload: Record<string, unknown>, files: UploadFile[]): Promise<{ id: string }> {
    const form = new FormData();
    form.append('payload', JSON.stringify(payload));
    for (const file of files) {
      const blob = new Blob([file.data as Uint8Array<ArrayBuffer>], {
        type: file.contentType ?? 'application/pdf',
      });
      form.append('files', blob, file.name);
    }
    return this.#json(CreatedEnvelopeSchema, 'POST', '/envelope/create', {
      body: { kind: 'form', value: form },
    });
  }

  useTemplate(payload: Record<string, unknown>): Promise<UseEnvelopeResult> {
    const form = new FormData();
    form.append('payload', JSON.stringify(payload));
    return this.#json(UseEnvelopeResultSchema, 'POST', '/envelope/use', {
      body: { kind: 'form', value: form },
    });
  }

  distributeEnvelope(envelopeId: string): Promise<DistributeResult> {
    return this.#json(DistributeResultSchema, 'POST', '/envelope/distribute', {
      body: { kind: 'json', value: { envelopeId } },
    });
  }

  async downloadEnvelopeItem(
    envelopeItemId: string,
    version: 'original' | 'signed' | 'pending' = 'signed',
  ): Promise<Uint8Array> {
    const path = `/envelope/item/${encodeURIComponent(envelopeItemId)}/download`;
    const { status, bytes } = await this.#send(
      'GET',
      path,
      { query: { version } },
      async (res) => ({ status: res.status, bytes: new Uint8Array(await res.arrayBuffer()) }),
    );
    if (!isPdf(bytes)) {
      throw new DocumensoError(
        `Documenso did not return a PDF for ${path} (version=${version}).`,
        status,
        'INVALID_RESPONSE',
      );
    }
    return bytes;
  }

  deleteEnvelope(envelopeId: string): Promise<{ success: boolean }> {
    return this.#json(SuccessSchema, 'POST', '/envelope/delete', {
      body: { kind: 'json', value: { envelopeId } },
    });
  }

  cancelEnvelope(envelopeId: string, reason?: string): Promise<{ success: boolean }> {
    return this.#json(SuccessSchema, 'POST', '/envelope/cancel', {
      body: { kind: 'json', value: { envelopeId, reason } },
    });
  }
}

/** True if the bytes start with the PDF magic number "%PDF-". */
export function isPdf(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

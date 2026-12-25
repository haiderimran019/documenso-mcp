import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { DocumensoClient, DocumensoError } from '../../src/client/documenso.js';
import { envelopeList, fullEnvelope, PDF_BYTES } from './fixtures.js';

const TOKEN = 'api_supersecrettoken123';
const BASE = 'http://localhost:3000/api/v2';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeClient(fetchImpl: typeof fetch, timeoutMs?: number) {
  return new DocumensoClient({ apiToken: TOKEN, baseUrl: BASE + '/', fetch: fetchImpl, timeoutMs });
}

async function catchError(p: Promise<unknown>): Promise<DocumensoError> {
  try {
    await p;
  } catch (err) {
    expect(err).toBeInstanceOf(DocumensoError);
    return err as DocumensoError;
  }
  throw new Error('expected the call to throw');
}

describe('DocumensoClient', () => {
  it('lists envelopes with the raw token, filters and a perPage cap of 100', async () => {
    const fetchMock = vi.fn(async (..._args: Parameters<typeof fetch>) =>
      jsonResponse(envelopeList()),
    );
    const client = makeClient(fetchMock as unknown as typeof fetch);

    const result = await client.listEnvelopes({
      status: 'DRAFT',
      type: 'DOCUMENT',
      perPage: 500,
      page: 2,
    });

    expect(result.data[0]?.title).toBe('NDA');
    const [url, init] = fetchMock.mock.calls[0]!;
    const u = new URL(String(url));
    expect(u.origin + u.pathname).toBe(`${BASE}/envelope`);
    expect(u.searchParams.get('status')).toBe('DRAFT');
    expect(u.searchParams.get('type')).toBe('DOCUMENT');
    expect(u.searchParams.get('perPage')).toBe('100');
    expect(u.searchParams.get('page')).toBe('2');
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(TOKEN);
    expect(headers.Authorization?.startsWith('Bearer')).toBe(false);
  });

  it('gets one envelope', async () => {
    const client = makeClient((async () => jsonResponse(fullEnvelope())) as typeof fetch);
    const env = await client.getEnvelope('envelope_abc');
    expect(env.envelopeItems[0]?.id).toBe('item_1');
  });

  it('sends create as multipart with a payload part and files', async () => {
    const fetchMock = vi.fn(async (..._args: Parameters<typeof fetch>) =>
      jsonResponse({ id: 'envelope_new' }),
    );
    const client = makeClient(fetchMock as unknown as typeof fetch);
    const res = await client.createEnvelope({ type: 'DOCUMENT', title: 'T' }, [
      { name: 'a.pdf', data: PDF_BYTES },
    ]);
    expect(res.id).toBe('envelope_new');
    const body = fetchMock.mock.calls[0]![1]!.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(JSON.parse(String(body.get('payload')))).toEqual({ type: 'DOCUMENT', title: 'T' });
    expect(body.getAll('files')).toHaveLength(1);
  });

  it('maps 401 to a wrong-or-expired token message without leaking the token', async () => {
    const client = makeClient((async () =>
      jsonResponse(
        { message: `Invalid token ${TOKEN}`, code: 'UNAUTHORIZED' },
        401,
      )) as typeof fetch);
    const err = await catchError(client.listEnvelopes());
    expect(err.status).toBe(401);
    expect(err.code).toBe('UNAUTHORIZED');
    expect(err.message).toMatch(/wrong, expired/);
    expect(err.message).not.toContain(TOKEN);
    expect(err.stack ?? '').not.toContain(TOKEN);
  });

  it('maps 404 and includes Documenso message', async () => {
    const client = makeClient((async () =>
      jsonResponse({ message: 'Envelope not found', code: 'NOT_FOUND' }, 404)) as typeof fetch);
    const err = await catchError(client.getEnvelope('nope'));
    expect(err.status).toBe(404);
    expect(err.code).toBe('NOT_FOUND');
    expect(err.message).toContain('Envelope not found');
  });

  it('leaves HTML out of the error when the base URL points at a web page', async () => {
    const client = makeClient(
      (async () => new Response('<!DOCTYPE html><html></html>', { status: 404 })) as typeof fetch,
    );
    const err = await catchError(client.listEnvelopes());
    expect(err.message).toMatch(/ends with \/api\/v2\.$/);
  });

  it('maps 429 to a rate-limit message', async () => {
    const client = makeClient(
      (async () => new Response('slow down', { status: 429 })) as typeof fetch,
    );
    const err = await catchError(client.listEnvelopes());
    expect(err.status).toBe(429);
    expect(err.code).toBe('RATE_LIMITED');
    expect(err.message).toMatch(/rate limit/i);
  });

  it('times out', async () => {
    const hanging = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      })) as typeof fetch;
    const client = makeClient(hanging, 50);
    const err = await catchError(client.listEnvelopes());
    expect(err.code).toBe('TIMEOUT');
    expect(err.message).toMatch(/did not respond/);
  });

  it('times out when the server starts a reply but never finishes it', async () => {
    const server = createHttpServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write('{"data":[');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    try {
      const client = new DocumensoClient({
        apiToken: TOKEN,
        baseUrl: `http://127.0.0.1:${port}`,
        timeoutMs: 100,
      });
      expect((await catchError(client.listEnvelopes())).code).toBe('TIMEOUT');
      expect((await catchError(client.downloadEnvelopeItem('item_1'))).code).toBe('TIMEOUT');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('reports network failures without the token', async () => {
    const client = makeClient((async () => {
      throw new TypeError(`fetch failed for ${TOKEN}`);
    }) as typeof fetch);
    const err = await catchError(client.listEnvelopes());
    expect(err.code).toBe('NETWORK');
    expect(err.message).not.toContain(TOKEN);
  });

  it('fails loudly on an unexpected response shape', async () => {
    const client = makeClient((async () => jsonResponse({ data: 'nope' })) as typeof fetch);
    const err = await catchError(client.listEnvelopes());
    expect(err.code).toBe('INVALID_RESPONSE');
  });

  it('fails when the base URL returns HTML instead of JSON', async () => {
    const client = makeClient(
      (async () =>
        new Response('<html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        })) as typeof fetch,
    );
    const err = await catchError(client.listEnvelopes());
    expect(err.code).toBe('INVALID_RESPONSE');
    expect(err.message).toMatch(/api\/v2/);
  });

  it('downloads a signed PDF and rejects non-PDF bytes', async () => {
    const ok = makeClient((async () => new Response(PDF_BYTES, { status: 200 })) as typeof fetch);
    expect((await ok.downloadEnvelopeItem('item_1')).length).toBe(PDF_BYTES.length);

    const bad = makeClient(
      (async () => new Response('not a pdf', { status: 200 })) as typeof fetch,
    );
    const err = await catchError(bad.downloadEnvelopeItem('item_1'));
    expect(err.code).toBe('INVALID_RESPONSE');
  });
});

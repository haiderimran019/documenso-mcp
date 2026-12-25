import { describe, expect, it, vi } from 'vitest';
import { checkConnection } from '../../src/check.js';
import { DocumensoError } from '../../src/client/documenso.js';
import { envelopeList } from './fixtures.js';

const BASE = 'http://localhost:3000/api/v2';

describe('documenso-mcp --check', () => {
  it('reports the server and document count after one read-only call', async () => {
    const listEnvelopes = vi.fn(async () => envelopeList());
    const r = await checkConnection({ listEnvelopes }, BASE);
    expect(r).toEqual({ ok: true, message: `OK: connected to ${BASE}. Documents found: 1.` });
    expect(listEnvelopes).toHaveBeenCalledTimes(1);
  });

  it('passes on the API error when the token is rejected', async () => {
    const listEnvelopes = vi.fn(async () => {
      throw new DocumensoError('Documenso rejected the API token (401)', 401, 'UNAUTHORIZED');
    });
    const r = await checkConnection({ listEnvelopes }, BASE);
    expect(r).toEqual({ ok: false, message: 'Documenso rejected the API token (401)' });
  });
});

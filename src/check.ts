import type { DocumensoApi } from './client/documenso.js';

/**
 * `documenso-mcp --check`: tests the token and URL with one read-only request,
 * so setup problems show up in the terminal and not inside an AI client.
 */
export async function checkConnection(
  client: Pick<DocumensoApi, 'listEnvelopes'>,
  baseUrl: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const { count } = await client.listEnvelopes({ type: 'DOCUMENT', perPage: 1 });
    return { ok: true, message: `OK: connected to ${baseUrl}. Documents found: ${count}.` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

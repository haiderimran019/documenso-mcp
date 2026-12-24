import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { envelopeIdSchema, fail, failFrom, hostedDisabled, ok } from './shared.js';
import { expandHome } from './create-from-pdf.js';
import { defineTool } from './types.js';

/** Makes a title safe to use as a file name on macOS, Windows and Linux. */
export function safeFileName(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s-]+|[.\s]+$/g, '')
    .slice(0, 150);
  return cleaned || 'document';
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** Never overwrites: "NDA.pdf", then "NDA (2).pdf", ... */
async function uniquePath(dir: string, base: string): Promise<string> {
  let candidate = join(dir, `${base}.pdf`);
  for (let n = 2; await exists(candidate); n++) candidate = join(dir, `${base} (${n}).pdf`);
  return candidate;
}

export const downloadSigned = defineTool({
  name: 'documenso_download_signed',
  title: 'Download signed PDF',
  description:
    'Download the signed PDF of a COMPLETED document (everyone has signed) to a folder on this computer and ' +
    "return the saved file path. Defaults to the user's Downloads folder; never overwrites existing files. " +
    'It refuses documents that are not COMPLETED; use documenso_get_envelope to check the status first.',
  inputSchema: z.object({
    envelopeId: envelopeIdSchema,
    outputDir: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Folder to save into (~ allowed). Default: ~/Downloads'),
  }),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  async handler({ client, mode, downloadDir }, { envelopeId, outputDir }) {
    if (mode === 'hosted') {
      return hostedDisabled('documenso_download_signed', 'it saves files to a local folder');
    }
    try {
      const e = await client.getEnvelope(envelopeId);
      if (e.status !== 'COMPLETED') {
        const pending =
          e.status === 'PENDING'
            ? e.recipients.filter((r) => r.signingStatus !== 'SIGNED').map((r) => r.email)
            : [];
        return fail(
          `"${e.title}" is ${e.status}, not COMPLETED, so there is no signed PDF yet.` +
            (pending.length ? ` Still waiting on: ${pending.join(', ')}.` : ''),
        );
      }
      if (e.envelopeItems.length === 0) return fail(`"${e.title}" has no files to download.`);

      const dir = expandHome(outputDir ?? downloadDir);
      await mkdir(dir, { recursive: true });

      const files: { itemId: string; path: string; bytes: number }[] = [];
      const items = [...e.envelopeItems].sort((a, b) => a.order - b.order);
      for (const item of items) {
        const bytes = await client.downloadEnvelopeItem(item.id, 'signed');
        const base = safeFileName(
          items.length === 1
            ? `${e.title} - signed`
            : `${e.title} - ${item.title.replace(/\.pdf$/i, '')} - signed`,
        );
        const path = await uniquePath(dir, base);
        await writeFile(path, bytes, { flag: 'wx' });
        files.push({ itemId: item.id, path, bytes: bytes.length });
      }
      return ok(
        [`Saved the signed PDF of "${e.title}":`, ...files.map((f) => `- ${f.path}`)].join('\n'),
        { id: e.id, title: e.title, files },
      );
    } catch (err) {
      return failFrom(err, `download the signed PDF for ${envelopeId}`);
    }
  },
});

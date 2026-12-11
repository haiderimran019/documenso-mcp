import { readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, extname, resolve } from 'node:path';
import { z } from 'zod';
import { RecipientRole, isPdf } from '../client/documenso.js';
import { emailSchema, fail, failFrom, hostedDisabled, ok } from './shared.js';
import { defineTool } from './types.js';

export const MAX_PDF_BYTES = 10 * 1024 * 1024;

export function expandHome(p: string): string {
  if (p === '~') return homedir();
  if (p.startsWith('~/')) return resolve(homedir(), p.slice(2));
  return resolve(p);
}

/**
 * One SIGNATURE field per signer on page 1, near the bottom, three per row.
 * Positions are percentages of the page. Without a field, Documenso can't send to a signer.
 */
export function defaultSignatureFields(index: number) {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return [
    {
      type: 'SIGNATURE',
      identifier: 0,
      page: 1,
      positionX: 5 + col * 31,
      positionY: Math.max(5, 86 - row * 9),
      width: 26,
      height: 6,
    },
  ];
}

export const createFromPdf = defineTool({
  name: 'documenso_create_from_pdf',
  title: 'Create draft from PDF',
  description:
    'Create a new DRAFT document in Documenso from a PDF file on this computer, with a title and recipients. ' +
    'This never sends anything. By default each SIGNER gets one signature box at the bottom of page 1, so the ' +
    'draft can be sent right away; set addSignatureFields to false to place fields yourself in Documenso. ' +
    'The file must be a real PDF under 10 MB. To send the draft afterwards, use documenso_send_envelope. ' +
    'For a document based on a saved template, use documenso_create_from_template instead.',
  inputSchema: z.object({
    filePath: z
      .string()
      .trim()
      .min(1)
      .describe('Absolute path to a local .pdf file (~ is allowed), e.g. ~/Documents/nda.pdf'),
    title: z.string().trim().min(1).max(255).describe('Document title shown to recipients'),
    recipients: z
      .array(
        z.object({
          email: emailSchema,
          name: z.string().trim().max(255).default('').describe('Recipient full name'),
          role: RecipientRole.default('SIGNER').describe(
            'SIGNER signs, APPROVER approves, VIEWER only views, CC gets a copy',
          ),
        }),
      )
      .min(1)
      .max(25)
      .describe('Who needs to act on the document'),
    subject: z.string().max(255).optional().describe('Email subject used when it is sent later'),
    message: z.string().max(5000).optional().describe('Email message used when it is sent later'),
    addSignatureFields: z
      .boolean()
      .default(true)
      .describe('Add one signature box per signer at the bottom of page 1 (default true)'),
  }),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  async handler({ client, mode }, input) {
    if (mode === 'hosted') {
      return hostedDisabled(
        'documenso_create_from_pdf',
        'it would read files from the server, not from your computer',
      );
    }
    const path = expandHome(input.filePath);
    if (extname(path).toLowerCase() !== '.pdf') {
      return fail(`"${input.filePath}" is not a .pdf file. Give the path to a PDF.`);
    }
    let size: number;
    try {
      const s = await stat(path);
      if (!s.isFile()) return fail(`"${path}" is not a file.`);
      size = s.size;
    } catch {
      return fail(
        `File not found: "${path}". Check the path; use an absolute path like ~/Documents/file.pdf.`,
      );
    }
    if (size === 0) return fail(`"${path}" is empty.`);
    if (size > MAX_PDF_BYTES) {
      return fail(
        `"${basename(path)}" is ${(size / 1024 / 1024).toFixed(1)} MB. The limit is 10 MB; compress or split it first.`,
      );
    }

    try {
      const data = new Uint8Array(await readFile(path));
      if (!isPdf(data))
        return fail(`"${basename(path)}" has a .pdf name but is not a valid PDF file.`);

      let signerIndex = 0;
      const recipients = input.recipients.map((r, i) => ({
        email: r.email,
        name: r.name,
        role: r.role,
        signingOrder: i + 1,
        ...(input.addSignatureFields && r.role === 'SIGNER'
          ? { fields: defaultSignatureFields(signerIndex++) }
          : {}),
      }));
      const meta: Record<string, string> = {};
      if (input.subject) meta.subject = input.subject;
      if (input.message) meta.message = input.message;

      const payload: Record<string, unknown> = {
        type: 'DOCUMENT',
        title: input.title,
        recipients,
        ...(Object.keys(meta).length ? { meta } : {}),
      };
      const created = await client.createEnvelope(payload, [{ name: basename(path), data }]);

      const text = [
        `Created a DRAFT "${input.title}" from ${basename(path)}. Nothing has been sent.`,
        `Draft id: ${created.id}`,
        'Recipients:',
        ...input.recipients.map(
          (r) => `- ${r.name ? `${r.name} <${r.email}>` : r.email} (${r.role})`,
        ),
        input.addSignatureFields
          ? 'Each signer has a signature box at the bottom of page 1. You can move it in Documenso before sending.'
          : 'No fields were added. Add signature fields in Documenso before sending.',
        'To send it for signing, use documenso_send_envelope with this draft id.',
      ].join('\n');
      return ok(text, {
        id: created.id,
        status: 'DRAFT',
        title: input.title,
        fileName: basename(path),
        fileSizeBytes: size,
        recipients: input.recipients,
        signatureFieldsAdded: input.addSignatureFields,
      });
    } catch (err) {
      return failFrom(err, 'create the draft');
    }
  },
});

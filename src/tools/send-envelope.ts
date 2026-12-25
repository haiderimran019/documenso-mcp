import { z } from 'zod';
import { envelopeIdSchema, fail, failFrom, ok } from './shared.js';
import { defineTool } from './types.js';

export const sendEnvelope = defineTool({
  name: 'documenso_send_envelope',
  title: 'Send document for signing',
  description:
    'Send a DRAFT document for signing. WARNING: this emails real people (every recipient on the document) ' +
    'and cannot be undone. Before calling it, show the user the document title and recipient list and get their ' +
    'explicit OK, then call with confirm: true. It refuses anything that is not a DRAFT or has no recipients. ' +
    'Use documenso_get_envelope first to check the recipients.',
  inputSchema: z.object({
    envelopeId: envelopeIdSchema,
    confirm: z
      .boolean()
      .default(false)
      .describe(
        'Must be true. Set it only after the user has explicitly agreed to send to these recipients.',
      ),
  }),
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: true,
  },
  async handler({ client }, { envelopeId, confirm }) {
    try {
      const e = await client.getEnvelope(envelopeId);
      const who = e.recipients.map((r) => (r.name ? `${r.name} <${r.email}>` : r.email)).join(', ');

      if (e.type !== 'DOCUMENT') {
        return fail(`"${e.title}" is a template, not a document. Create a draft from it first.`);
      }
      if (e.status !== 'DRAFT') {
        return fail(
          `"${e.title}" is ${e.status}, not a DRAFT, so it was not sent. Only drafts can be sent.` +
            (e.status === 'PENDING'
              ? ' It has already been sent and is waiting for signatures.'
              : ''),
        );
      }
      if (e.recipients.length === 0) {
        return fail(`"${e.title}" has no recipients. Add at least one recipient before sending.`);
      }
      if (confirm !== true) {
        return fail(
          `Not sent: confirmation required. Sending "${e.title}" will email ${e.recipients.length} ` +
            `recipient(s): ${who}. Ask the user to confirm, then call again with confirm: true.`,
        );
      }

      const res = await client.distributeEnvelope(e.id);
      if (!res.success) {
        return fail(
          `Documenso did not confirm that "${e.title}" was sent. ` +
            'Check its status with documenso_get_envelope before trying again.',
        );
      }
      const recipients = res.recipients.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        role: r.role,
      }));
      return ok(
        [
          `Sent "${e.title}" for signing. Documenso is emailing:`,
          ...recipients.map((r) => `- ${r.name ? `${r.name} <${r.email}>` : r.email} (${r.role})`),
          `Use documenso_get_envelope with id ${e.id} to track signatures.`,
        ].join('\n'),
        { id: e.id, title: e.title, status: 'PENDING', recipients },
      );
    } catch (err) {
      return failFrom(err, `send document ${envelopeId}`);
    }
  },
});

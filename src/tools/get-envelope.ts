import { z } from 'zod';
import {
  READ_ONLY,
  envelopeIdSchema,
  failFrom,
  formatDate,
  ok,
  recipientLine,
  recipientSummary,
} from './shared.js';
import { defineTool } from './types.js';

export const getEnvelope = defineTool({
  name: 'documenso_get_envelope',
  title: 'Get document status',
  description:
    "Get one document's (envelope's) status, recipients and each recipient's signing status " +
    '(signed or not, sent or not, opened or not). Use this to answer "has X signed yet?" or before ' +
    'sending or downloading. Needs an envelope id; use documenso_list_envelopes first if you only know the title.',
  inputSchema: z.object({ envelopeId: envelopeIdSchema }),
  annotations: READ_ONLY,
  async handler({ client }, { envelopeId }) {
    try {
      const e = await client.getEnvelope(envelopeId);
      const signed = e.recipients.filter((r) => r.signingStatus === 'SIGNED').length;
      const text = [
        `${e.title} (${e.type === 'TEMPLATE' ? 'template' : 'document'})`,
        `Status: ${e.status}  |  ${signed}/${e.recipients.length} signed`,
        `Created: ${formatDate(e.createdAt)}  |  Completed: ${formatDate(e.completedAt)}`,
        `Id: ${e.id}`,
        e.recipients.length ? 'Recipients:' : 'Recipients: none yet',
        ...e.recipients.map((r) => `- ${recipientLine(r)}`),
        `Files: ${e.envelopeItems.map((i) => i.title).join(', ') || 'none'}`,
      ].join('\n');
      return ok(text, {
        id: e.id,
        title: e.title,
        type: e.type,
        status: e.status,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
        completedAt: e.completedAt ?? null,
        recipients: e.recipients.map(recipientSummary),
        items: e.envelopeItems.map((i) => ({ id: i.id, title: i.title })),
      });
    } catch (err) {
      return failFrom(err, `get document ${envelopeId}`);
    }
  },
});

import { z } from 'zod';
import { EnvelopeStatus } from '../client/documenso.js';
import { READ_ONLY, emptyPageText, failFrom, formatDate, ok } from './shared.js';
import { defineTool } from './types.js';

export const listEnvelopes = defineTool({
  name: 'documenso_list_envelopes',
  title: 'List documents',
  description:
    'List e-signature documents (envelopes) in Documenso, newest first, with their status. ' +
    'Use this to find a document id, or to answer "what is waiting for signature / still a draft / done?". ' +
    'Filter with status: DRAFT (not sent yet), PENDING (sent, waiting for signatures), COMPLETED (everyone signed), ' +
    'REJECTED or CANCELLED. Use query to search by title. ' +
    "Do not use this for templates (use documenso_list_templates) or for one document's signer details " +
    '(use documenso_get_envelope).',
  inputSchema: z.object({
    status: EnvelopeStatus.optional().describe('Only return documents with this status'),
    query: z.string().trim().min(1).optional().describe('Search text matched against the title'),
    page: z.number().int().min(1).default(1).describe('Page number, starting at 1'),
    perPage: z.number().int().min(1).max(100).default(20).describe('Results per page (1-100)'),
  }),
  annotations: READ_ONLY,
  async handler({ client }, input) {
    try {
      const res = await client.listEnvelopes({
        type: 'DOCUMENT',
        status: input.status,
        query: input.query,
        page: input.page,
        perPage: input.perPage,
      });
      const envelopes = res.data.map((e) => ({
        id: e.id,
        title: e.title,
        status: e.status,
        createdAt: e.createdAt,
        completedAt: e.completedAt ?? null,
        recipientCount: e.recipients.length,
        signedCount: e.recipients.filter((r) => r.signingStatus === 'SIGNED').length,
      }));
      const filter =
        (input.status ? ` with status ${input.status}` : '') +
        (input.query ? ` matching "${input.query}"` : '');
      const header =
        envelopes.length === 0
          ? emptyPageText(res, `document(s)${filter}`, `No documents found${filter}.`)
          : `${res.count} document(s)${filter}. Page ${res.currentPage} of ${Math.max(res.totalPages, 1)}:`;
      const lines = envelopes.map(
        (e) =>
          `- ${e.title} | ${e.status} | ${e.signedCount}/${e.recipientCount} signed | created ${formatDate(e.createdAt)} | id: ${e.id}`,
      );
      return ok([header, ...lines].join('\n'), {
        envelopes,
        page: res.currentPage,
        perPage: res.perPage,
        totalPages: res.totalPages,
        totalCount: res.count,
      });
    } catch (err) {
      return failFrom(err, 'list documents');
    }
  },
});

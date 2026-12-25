import { z } from 'zod';
import { READ_ONLY, emptyPageText, failFrom, ok } from './shared.js';
import { defineTool } from './types.js';

export const listTemplates = defineTool({
  name: 'documenso_list_templates',
  title: 'List templates',
  description:
    'List reusable Documenso templates with their ids, titles and recipient slots (each slot has a ' +
    'templateRecipientId and role). Use this before documenso_create_from_template to find the template id ' +
    'and which recipient slots to fill. Do not use it to list sent or draft documents (use documenso_list_envelopes).',
  inputSchema: z.object({
    query: z.string().trim().min(1).optional().describe('Search text matched against the title'),
    page: z.number().int().min(1).default(1).describe('Page number, starting at 1'),
    perPage: z.number().int().min(1).max(100).default(20).describe('Results per page (1-100)'),
  }),
  annotations: READ_ONLY,
  async handler({ client }, input) {
    try {
      const res = await client.listEnvelopes({
        type: 'TEMPLATE',
        query: input.query,
        page: input.page,
        perPage: input.perPage,
      });
      const templates = res.data.map((t) => ({
        id: t.id,
        title: t.title,
        recipientSlots: [...t.recipients]
          .sort((a, b) => (a.signingOrder ?? 0) - (b.signingOrder ?? 0) || a.id - b.id)
          .map((r) => ({
            templateRecipientId: r.id,
            role: r.role,
            placeholderName: r.name,
            placeholderEmail: r.email,
          })),
      }));
      if (templates.length === 0) {
        const none = input.query
          ? `No templates match "${input.query}". Try other words, or leave out the search.`
          : 'No templates found. Create one in Documenso under Templates, then try again.';
        return ok(emptyPageText(res, 'template(s)', none), {
          templates: [],
          page: res.currentPage,
          totalPages: res.totalPages,
          totalCount: res.count,
        });
      }
      const lines = templates.map((t) => {
        const slots = t.recipientSlots.length
          ? t.recipientSlots
              .map(
                (s) =>
                  `#${s.templateRecipientId} ${s.role}${s.placeholderName ? ` "${s.placeholderName}"` : ''}`,
              )
              .join(', ')
          : 'no recipient slots';
        return `- ${t.title} | id: ${t.id} | slots: ${slots}`;
      });
      return ok(
        [
          `${res.count} template(s), page ${res.currentPage} of ${Math.max(res.totalPages, 1)}:`,
          ...lines,
        ].join('\n'),
        { templates, page: res.currentPage, totalPages: res.totalPages, totalCount: res.count },
      );
    } catch (err) {
      return failFrom(err, 'list templates');
    }
  },
});

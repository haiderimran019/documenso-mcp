import { z } from 'zod';
import { emailSchema, fail, failFrom, ok } from './shared.js';
import { defineTool } from './types.js';

const prefillField = z
  .object({
    id: z.number().int().describe('Field id in the template'),
    type: z
      .enum(['text', 'number', 'radio', 'checkbox', 'dropdown', 'date'])
      .describe('Field type, as set up in the template'),
    value: z
      .union([z.string(), z.array(z.string())])
      .describe('Value to prefill. Use an array of strings only for checkbox fields.'),
    label: z.string().optional(),
  })
  .describe('A template field to prefill before the recipient sees it');

export const createFromTemplate = defineTool({
  name: 'documenso_create_from_template',
  title: 'Create draft from template',
  description:
    'Create a new DRAFT document from a Documenso template, filling its recipient slots with real people and ' +
    'optionally prefilling fields. This never sends anything: the result is a draft that only you can see. ' +
    'To send it afterwards, use documenso_send_envelope. Get the template id and its recipient slots from ' +
    'documenso_list_templates. If you leave out templateRecipientId, recipients fill the slots in order.',
  inputSchema: z.object({
    templateId: z.string().trim().min(1).describe('Template id from documenso_list_templates'),
    title: z.string().trim().min(1).max(255).optional().describe('Title for the new draft'),
    recipients: z
      .array(
        z.object({
          email: emailSchema,
          name: z.string().trim().max(255).optional().describe('Recipient full name'),
          templateRecipientId: z
            .number()
            .int()
            .optional()
            .describe('Which template slot this person fills (from documenso_list_templates)'),
        }),
      )
      .min(1)
      .describe('People to put into the template recipient slots'),
    prefillFields: z.array(prefillField).optional(),
  }),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  async handler({ client }, input) {
    try {
      const template = await client.getEnvelope(input.templateId);
      if (template.type !== 'TEMPLATE') {
        return fail(
          `${input.templateId} is a document, not a template. Use documenso_list_templates to find a template id.`,
        );
      }
      const slots = [...template.recipients].sort(
        (a, b) => (a.signingOrder ?? 0) - (b.signingOrder ?? 0) || a.id - b.id,
      );
      if (slots.length === 0) {
        return fail(
          `Template "${template.title}" has no recipient slots. Add recipients to the template in Documenso first.`,
        );
      }

      const used = new Set<number>();
      const mapped: { id: number; email: string; name?: string }[] = [];
      const unassigned = input.recipients.filter((r) => r.templateRecipientId === undefined);
      for (const r of input.recipients) {
        if (r.templateRecipientId === undefined) continue;
        if (!slots.some((s) => s.id === r.templateRecipientId)) {
          return fail(
            `templateRecipientId ${r.templateRecipientId} is not a slot in "${template.title}". ` +
              `Valid slots: ${slots.map((s) => `${s.id} (${s.role})`).join(', ')}.`,
          );
        }
        if (used.has(r.templateRecipientId)) {
          return fail(`Two recipients were given for slot ${r.templateRecipientId}.`);
        }
        used.add(r.templateRecipientId);
        mapped.push({ id: r.templateRecipientId, email: r.email, name: r.name });
      }
      const free = slots.filter((s) => !used.has(s.id));
      if (unassigned.length > free.length) {
        return fail(
          `Template "${template.title}" has ${slots.length} recipient slot(s) but ${input.recipients.length} recipients were given.`,
        );
      }
      unassigned.forEach((r, i) => mapped.push({ id: free[i]!.id, email: r.email, name: r.name }));

      const payload: Record<string, unknown> = {
        envelopeId: template.id,
        distributeDocument: false, // never send from this tool
        recipients: mapped.map((m) => (m.name ? m : { id: m.id, email: m.email })),
      };
      if (input.title) payload.override = { title: input.title };
      if (input.prefillFields?.length) payload.prefillFields = input.prefillFields;

      const created = await client.useTemplate(payload);
      const recipients = created.recipients.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        role: r.role,
      }));
      const unfilled = slots.length - mapped.length;
      const text = [
        `Created a DRAFT from template "${template.title}". Nothing has been sent.`,
        `Draft id: ${created.id}`,
        'Recipients:',
        ...recipients.map((r) => `- ${r.name ? `${r.name} <${r.email}>` : r.email} (${r.role})`),
        ...(unfilled > 0
          ? [`Note: ${unfilled} template slot(s) were left with their placeholder values.`]
          : []),
        'To send it for signing, use documenso_send_envelope with this draft id.',
      ].join('\n');
      return ok(text, {
        id: created.id,
        status: 'DRAFT',
        templateId: template.id,
        templateTitle: template.title,
        recipients,
      });
    } catch (err) {
      return failFrom(err, 'create a draft from the template');
    }
  },
});

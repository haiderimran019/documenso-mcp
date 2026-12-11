import { z } from 'zod';

/**
 * Response schemas for the Documenso API v2, checked against the live OpenAPI spec
 * (https://app.documenso.com/api/v2/openapi.json) on 2026-12-11.
 *
 * Only the fields this server uses are validated. Objects are "loose" so that new
 * fields Documenso adds later don't break us, but a missing or wrongly-typed field
 * we rely on fails loudly.
 */

export const EnvelopeStatus = z.enum(['DRAFT', 'PENDING', 'COMPLETED', 'REJECTED', 'CANCELLED']);
export type EnvelopeStatus = z.infer<typeof EnvelopeStatus>;

export const EnvelopeType = z.enum(['DOCUMENT', 'TEMPLATE']);
export type EnvelopeType = z.infer<typeof EnvelopeType>;

export const RecipientRole = z.enum(['CC', 'SIGNER', 'VIEWER', 'APPROVER', 'ASSISTANT']);
export type RecipientRole = z.infer<typeof RecipientRole>;

export const RecipientSchema = z.looseObject({
  id: z.number(),
  email: z.string(),
  name: z.string(),
  role: RecipientRole,
  signingStatus: z.enum(['NOT_SIGNED', 'SIGNED', 'REJECTED']),
  sendStatus: z.enum(['NOT_SENT', 'SENT']),
  readStatus: z.enum(['NOT_OPENED', 'OPENED']),
  signedAt: z.string().nullish(),
  signingOrder: z.number().nullish(),
  rejectionReason: z.string().nullish(),
});
export type Recipient = z.infer<typeof RecipientSchema>;

export const EnvelopeSummarySchema = z.looseObject({
  id: z.string(),
  type: EnvelopeType,
  status: EnvelopeStatus,
  title: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullish(),
  recipients: z.array(RecipientSchema),
});
export type EnvelopeSummary = z.infer<typeof EnvelopeSummarySchema>;

export const EnvelopeItemSchema = z.looseObject({
  id: z.string(),
  title: z.string(),
  order: z.number(),
});
export type EnvelopeItem = z.infer<typeof EnvelopeItemSchema>;

export const EnvelopeSchema = EnvelopeSummarySchema.extend({
  envelopeItems: z.array(EnvelopeItemSchema),
});
export type Envelope = z.infer<typeof EnvelopeSchema>;

export const EnvelopeListSchema = z.looseObject({
  data: z.array(EnvelopeSummarySchema),
  count: z.number(),
  currentPage: z.number(),
  perPage: z.number(),
  totalPages: z.number(),
});
export type EnvelopeList = z.infer<typeof EnvelopeListSchema>;

export const CreatedEnvelopeSchema = z.looseObject({ id: z.string() });

const ResultRecipientSchema = z.looseObject({
  id: z.number(),
  name: z.string(),
  email: z.string(),
  role: RecipientRole,
});

export const UseEnvelopeResultSchema = z.looseObject({
  id: z.string(),
  recipients: z.array(ResultRecipientSchema),
});
export type UseEnvelopeResult = z.infer<typeof UseEnvelopeResultSchema>;

export const DistributeResultSchema = z.looseObject({
  success: z.boolean(),
  id: z.string(),
  recipients: z.array(ResultRecipientSchema),
});
export type DistributeResult = z.infer<typeof DistributeResultSchema>;

export const SuccessSchema = z.looseObject({ success: z.boolean() });

export const ErrorBodySchema = z.looseObject({
  message: z.string().optional(),
  code: z.string().optional(),
});

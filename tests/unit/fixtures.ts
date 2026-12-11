import type { Envelope, EnvelopeList, Recipient } from '../../src/client/documenso.js';

export const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n%fake test pdf\n%%EOF\n');

export function recipient(overrides: Partial<Recipient> = {}): Recipient {
  return {
    id: 1,
    email: 'signer@example.com',
    name: 'Sam Signer',
    role: 'SIGNER',
    signingStatus: 'NOT_SIGNED',
    sendStatus: 'NOT_SENT',
    readStatus: 'NOT_OPENED',
    signedAt: null,
    signingOrder: 1,
    ...overrides,
  };
}

export function fullEnvelope(overrides: Partial<Envelope> = {}): Envelope {
  return {
    id: 'envelope_abc',
    type: 'DOCUMENT',
    status: 'DRAFT',
    title: 'NDA',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    completedAt: null,
    recipients: [recipient()],
    envelopeItems: [{ id: 'item_1', title: 'nda.pdf', order: 1 }],
    ...overrides,
  };
}

export function envelopeList(items: Envelope[] = [fullEnvelope()]): EnvelopeList {
  return {
    data: items.map(({ envelopeItems: _items, ...rest }) => rest),
    count: items.length,
    currentPage: 1,
    perPage: 20,
    totalPages: 1,
  };
}

import { createFromPdf } from './create-from-pdf.js';
import { createFromTemplate } from './create-from-template.js';
import { downloadSigned } from './download-signed.js';
import { getEnvelope } from './get-envelope.js';
import { listEnvelopes } from './list-envelopes.js';
import { listTemplates } from './list-templates.js';
import { sendEnvelope } from './send-envelope.js';

export const tools = [
  listEnvelopes,
  getEnvelope,
  listTemplates,
  createFromTemplate,
  createFromPdf,
  sendEnvelope,
  downloadSigned,
] as const;

export {
  createFromPdf,
  createFromTemplate,
  downloadSigned,
  getEnvelope,
  listEnvelopes,
  listTemplates,
  sendEnvelope,
};

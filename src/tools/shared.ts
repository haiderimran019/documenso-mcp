import { z } from 'zod';
import { DocumensoError, type DocumensoApi, type Recipient } from '../client/documenso.js';

export type Mode = 'local' | 'hosted';

export interface ToolContext {
  client: DocumensoApi;
  /** 'hosted' disables tools that touch the server's file system. */
  mode: Mode;
  /** Default folder for downloads in local mode. */
  downloadDir: string;
}

export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export function ok(text: string, structuredContent?: Record<string, unknown>): ToolResult {
  return structuredContent
    ? { content: [{ type: 'text', text }], structuredContent }
    : { content: [{ type: 'text', text }] };
}

export function fail(text: string): ToolResult {
  return { content: [{ type: 'text', text }], isError: true };
}

/** Turns any thrown value into an actionable tool error. */
export function failFrom(err: unknown, action: string): ToolResult {
  if (err instanceof DocumensoError) return fail(`Could not ${action}. ${err.message}`);
  const msg = err instanceof Error ? err.message : String(err);
  return fail(`Could not ${action}. ${msg}`);
}

export const hostedDisabled = (tool: string, why: string): ToolResult =>
  fail(
    `${tool} is turned off on the hosted server because ${why}. ` +
      'Run the server locally (npx -y @haiderimran019/documenso-mcp) to use it.',
  );

export const envelopeIdSchema = z
  .string()
  .trim()
  .min(1)
  .describe('Envelope id, e.g. "envelope_abc123". Get it from documenso_list_envelopes.');

export const emailSchema = z.email().describe('Recipient email address');

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

export function recipientLine(r: Recipient): string {
  const who = r.name ? `${r.name} <${r.email}>` : r.email;
  const signed =
    r.signingStatus === 'SIGNED' ? `signed ${formatDate(r.signedAt)}` : r.signingStatus;
  const reason = r.rejectionReason ? ` (reason: ${r.rejectionReason})` : '';
  return `${who} — ${r.role}, ${signed}${reason}, ${r.sendStatus === 'SENT' ? 'sent' : 'not sent'}, ${
    r.readStatus === 'OPENED' ? 'opened' : 'not opened'
  }`;
}

/** Text for a list page with no rows: either past the last page, or nothing matches at all. */
export function emptyPageText(
  res: { count: number; totalPages: number; currentPage: number },
  what: string,
  noMatches: string,
): string {
  if (res.count === 0) return noMatches;
  return `Page ${res.currentPage} is empty: there are ${res.count} ${what} on ${res.totalPages} page(s). Ask for a lower page number.`;
}

export function recipientSummary(r: Recipient) {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    signingStatus: r.signingStatus,
    sendStatus: r.sendStatus,
    readStatus: r.readStatus,
    signedAt: r.signedAt ?? null,
    rejectionReason: r.rejectionReason ?? null,
  };
}

export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

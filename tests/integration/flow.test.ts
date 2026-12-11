/**
 * Full-flow integration test against a LOCAL self-hosted Documenso.
 *
 * Runs only when DOCUMENSO_API_TOKEN and DOCUMENSO_BASE_URL are set (from the shell or ./.env),
 * and refuses to run unless the base URL points at localhost, so it can never touch
 * app.documenso.com or anyone's real account.
 *
 *   npm run test:integration
 *
 * Optional: MAILPIT_URL (default http://localhost:8025) to check the signing email arrived.
 */
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DocumensoClient } from '../../src/client/documenso.js';
import {
  createFromPdf,
  createFromTemplate,
  downloadSigned,
  getEnvelope,
  listEnvelopes,
  listTemplates,
  sendEnvelope,
} from '../../src/tools/index.js';
import type { ToolContext, ToolResult } from '../../src/tools/shared.js';

// Variables already in the environment (e.g. CI, or `--env-file=.env.ci`) win over ./.env.
const envFile = new URL('../../.env', import.meta.url);
if (!process.env.DOCUMENSO_API_TOKEN && existsSync(envFile)) process.loadEnvFile(envFile);

const TOKEN = process.env.DOCUMENSO_API_TOKEN?.trim();
const BASE_URL = process.env.DOCUMENSO_BASE_URL?.trim();
const MAILPIT_URL = (process.env.MAILPIT_URL ?? 'http://localhost:8025').replace(/\/+$/, '');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const configured = Boolean(TOKEN && BASE_URL);
if (configured && !LOCAL_HOSTS.has(new URL(BASE_URL!).hostname)) {
  throw new Error(
    `Refusing to run integration tests against ${new URL(BASE_URL!).host}: ` +
      'DOCUMENSO_BASE_URL must point at localhost. These tests create and send real documents.',
  );
}

const text = (r: ToolResult) => r.content.map((c) => c.text).join('\n');
function expectOk(r: ToolResult): Record<string, unknown> {
  if (r.isError) throw new Error(`Tool failed: ${text(r)}`);
  return r.structuredContent ?? {};
}

async function waitFor<T>(fn: () => Promise<T | undefined>, ms = 20_000): Promise<T | undefined> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return undefined;
}

describe.skipIf(!configured)('integration: local Documenso full flow', () => {
  const client = new DocumensoClient({
    apiToken: TOKEN ?? 'x',
    baseUrl: BASE_URL ?? 'http://localhost',
  });
  let dir: string;
  let ctx: ToolContext;
  const runId = Date.now().toString(36);
  const title = `documenso-mcp integration ${runId}`;
  const recipientEmail = `integration-${runId}@documenso.local`;
  let envelopeId: string | undefined;
  let templateId: string | undefined;
  let fromTemplateId: string | undefined;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'documenso-mcp-it-'));
    ctx = { client, mode: 'local', downloadDir: dir };
  });

  afterAll(async () => {
    // Clean up: delete works for drafts and templates; fall back to cancelling sent documents.
    for (const id of [envelopeId, fromTemplateId, templateId]) {
      if (!id) continue;
      await client
        .deleteEnvelope(id)
        .catch(() => client.cancelEnvelope(id, 'test cleanup'))
        .catch(() => undefined);
    }
    await rm(dir, { recursive: true, force: true });
  });

  it('creates a draft from a template without sending', async () => {
    // Set up a template through the API: one SIGNER slot with a signature field.
    const pdf = new Uint8Array(await readFile(new URL('../fixtures/test.pdf', import.meta.url)));
    const tpl = await client.createEnvelope(
      {
        type: 'TEMPLATE',
        title: `IT template ${runId}`,
        recipients: [
          {
            email: '',
            name: 'Client',
            role: 'SIGNER',
            fields: [
              {
                type: 'SIGNATURE',
                identifier: 0,
                page: 1,
                positionX: 10,
                positionY: 80,
                width: 30,
                height: 6,
              },
            ],
          },
        ],
      },
      [{ name: 'template.pdf', data: pdf }],
    );
    templateId = tpl.id;

    const listed = expectOk(
      await listTemplates.handler(ctx, listTemplates.inputSchema.parse({ query: runId })),
    );
    const found = (listed.templates as { id: string; recipientSlots: unknown[] }[]).find(
      (t) => t.id === templateId,
    );
    expect(found?.recipientSlots).toHaveLength(1);

    const email = `from-template-${runId}@documenso.local`;
    const created = expectOk(
      await createFromTemplate.handler(
        ctx,
        createFromTemplate.inputSchema.parse({
          templateId,
          title: `From template ${runId}`,
          recipients: [{ email, name: 'Template Signer' }],
        }),
      ),
    );
    fromTemplateId = created.id as string;
    const got = expectOk(
      await getEnvelope.handler(ctx, getEnvelope.inputSchema.parse({ envelopeId: fromTemplateId })),
    );
    expect(got.status).toBe('DRAFT');
    expect(got.title).toBe(`From template ${runId}`);
    expect((got.recipients as { email: string; sendStatus: string }[])[0]).toMatchObject({
      email,
      sendStatus: 'NOT_SENT',
    });
  });

  it('creates a draft from a PDF', async () => {
    const pdf = join(dir, 'integration-test.pdf');
    await copyFile(new URL('../fixtures/test.pdf', import.meta.url), pdf);
    const data = expectOk(
      await createFromPdf.handler(
        ctx,
        createFromPdf.inputSchema.parse({
          filePath: pdf,
          title,
          recipients: [{ email: recipientEmail, name: 'Integration Test' }],
          subject: `Please sign: ${title}`,
        }),
      ),
    );
    envelopeId = data.id as string;
    expect(envelopeId).toMatch(/\S/);
  });

  it('finds the draft in the list', async () => {
    const data = expectOk(
      await listEnvelopes.handler(
        ctx,
        listEnvelopes.inputSchema.parse({ status: 'DRAFT', query: runId }),
      ),
    );
    const ids = (data.envelopes as { id: string }[]).map((e) => e.id);
    expect(ids).toContain(envelopeId);
  });

  it('gets the draft with its recipient', async () => {
    const data = expectOk(
      await getEnvelope.handler(ctx, getEnvelope.inputSchema.parse({ envelopeId })),
    );
    expect(data.status).toBe('DRAFT');
    expect((data.recipients as { email: string }[])[0]?.email).toBe(recipientEmail);
  });

  it('refuses to send without confirm, and refuses to download an incomplete document', async () => {
    const noConfirm = await sendEnvelope.handler(
      ctx,
      sendEnvelope.inputSchema.parse({ envelopeId }),
    );
    expect(noConfirm.isError).toBe(true);
    const dl = await downloadSigned.handler(ctx, downloadSigned.inputSchema.parse({ envelopeId }));
    expect(dl.isError).toBe(true);
  });

  it('sends it and the status changes to PENDING', async () => {
    expectOk(
      await sendEnvelope.handler(
        ctx,
        sendEnvelope.inputSchema.parse({ envelopeId, confirm: true }),
      ),
    );
    const data = expectOk(
      await getEnvelope.handler(ctx, getEnvelope.inputSchema.parse({ envelopeId })),
    );
    expect(data.status).toBe('PENDING');
    const again = await sendEnvelope.handler(
      ctx,
      sendEnvelope.inputSchema.parse({ envelopeId, confirm: true }),
    );
    expect(text(again)).toMatch(/not a DRAFT/);
  });

  it('delivers the signing email to Mailpit (skipped if Mailpit is not reachable)', async (t) => {
    const reachable = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=1`).then(
      (r) => r.ok,
      () => false,
    );
    if (!reachable) return t.skip();
    const found = await waitFor(async () => {
      const res = await fetch(
        `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${recipientEmail}`)}`,
      );
      const body = (await res.json()) as { messages?: { Subject: string }[] };
      return body.messages?.length ? body.messages : undefined;
    });
    expect(found, `no email for ${recipientEmail} in Mailpit`).toBeDefined();
  });
});

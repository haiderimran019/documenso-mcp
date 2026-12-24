import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumensoError, type DocumensoApi } from '../../src/client/documenso.js';
import type { ToolContext } from '../../src/tools/shared.js';
import {
  createFromPdf,
  createFromTemplate,
  downloadSigned,
  getEnvelope,
  listEnvelopes,
  listTemplates,
  sendEnvelope,
  tools,
} from '../../src/tools/index.js';
import { safeFileName } from '../../src/tools/download-signed.js';
import { envelopeList, fullEnvelope, PDF_BYTES, recipient } from './fixtures.js';

function mockClient(overrides: Partial<Record<keyof DocumensoApi, unknown>> = {}) {
  return {
    listEnvelopes: vi.fn(async () => envelopeList()),
    getEnvelope: vi.fn(async () => fullEnvelope()),
    createEnvelope: vi.fn(async () => ({ id: 'envelope_new' })),
    useTemplate: vi.fn(async () => ({
      id: 'envelope_fromtpl',
      recipients: [{ id: 9, name: 'Alex', email: 'alex@example.com', role: 'SIGNER' as const }],
    })),
    distributeEnvelope: vi.fn(async () => ({
      success: true,
      id: 'envelope_abc',
      recipients: [
        { id: 1, name: 'Sam Signer', email: 'signer@example.com', role: 'SIGNER' as const },
      ],
    })),
    downloadEnvelopeItem: vi.fn(async () => PDF_BYTES),
    deleteEnvelope: vi.fn(async () => ({ success: true })),
    cancelEnvelope: vi.fn(async () => ({ success: true })),
    ...overrides,
  } as unknown as DocumensoApi & Record<keyof DocumensoApi, ReturnType<typeof vi.fn>>;
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'documenso-mcp-test-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

function ctx(client: DocumensoApi, mode: ToolContext['mode'] = 'local'): ToolContext {
  return { client, mode, downloadDir: dir };
}
const text = (r: { content: { text: string }[] }) => r.content.map((c) => c.text).join('\n');
/** Parse input through the tool's own schema so defaults apply, like the SDK does. */
const parse = <T extends { inputSchema: { parse: (v: unknown) => unknown } }>(
  tool: T,
  input: unknown,
) => tool.inputSchema.parse(input) as never;

describe('tool registry', () => {
  it('has 7 uniquely named tools with descriptions and annotations', () => {
    expect(tools).toHaveLength(7);
    expect(new Set(tools.map((t) => t.name)).size).toBe(7);
    for (const t of tools) {
      expect(t.name).toMatch(/^documenso_/);
      expect(t.description.length).toBeGreaterThan(80);
      expect(typeof t.annotations.readOnlyHint).toBe('boolean');
    }
    expect(sendEnvelope.annotations.destructiveHint).toBe(true);
    expect(sendEnvelope.description).toMatch(/emails real people/);
  });
});

describe('documenso_list_envelopes', () => {
  it('lists documents only, with status filter and readable text', async () => {
    const client = mockClient();
    const r = await listEnvelopes.handler(ctx(client), parse(listEnvelopes, { status: 'DRAFT' }));
    expect(r.isError).toBeUndefined();
    expect(client.listEnvelopes).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'DOCUMENT', status: 'DRAFT', page: 1, perPage: 20 }),
    );
    expect(text(r)).toContain('NDA | DRAFT | 0/1 signed');
    expect(r.structuredContent).toMatchObject({
      totalCount: 1,
      envelopes: [{ id: 'envelope_abc', recipientCount: 1 }],
    });
  });

  it('says so when empty', async () => {
    const client = mockClient({ listEnvelopes: vi.fn(async () => envelopeList([])) });
    const r = await listEnvelopes.handler(
      ctx(client),
      parse(listEnvelopes, { status: 'COMPLETED' }),
    );
    expect(text(r)).toBe('No documents found with status COMPLETED.');
  });

  it('says a page is past the end instead of claiming there is nothing', async () => {
    const pastEnd = { ...envelopeList([]), count: 30, currentPage: 9, totalPages: 2 };
    const client = mockClient({ listEnvelopes: vi.fn(async () => pastEnd) });
    const docs = await listEnvelopes.handler(ctx(client), parse(listEnvelopes, { page: 9 }));
    expect(text(docs)).toMatch(/Page 9 is empty: there are 30 document\(s\) on 2 page\(s\)/);
    const tpls = await listTemplates.handler(ctx(client), parse(listTemplates, { page: 9 }));
    expect(text(tpls)).toMatch(/Page 9 is empty: there are 30 template\(s\)/);
  });

  it('names the search text when nothing matches it', async () => {
    const client = mockClient({ listEnvelopes: vi.fn(async () => envelopeList([])) });
    const docs = await listEnvelopes.handler(ctx(client), parse(listEnvelopes, { query: 'lease' }));
    expect(text(docs)).toBe('No documents found matching "lease".');
    const tpls = await listTemplates.handler(ctx(client), parse(listTemplates, { query: 'lease' }));
    expect(text(tpls)).toMatch(/No templates match "lease"/);
  });

  it('rejects perPage over 100 at the schema', () => {
    expect(() => listEnvelopes.inputSchema.parse({ perPage: 101 })).toThrow();
  });

  it('turns API errors into isError with the message', async () => {
    const client = mockClient({
      listEnvelopes: vi.fn(async () => {
        throw new DocumensoError(
          'Documenso rejected the API token (401): it is wrong, expired',
          401,
          'UNAUTHORIZED',
        );
      }),
    });
    const r = await listEnvelopes.handler(ctx(client), parse(listEnvelopes, {}));
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/Could not list documents.*401/);
  });
});

describe('documenso_get_envelope', () => {
  it('returns status and per-recipient signing status', async () => {
    const client = mockClient({
      getEnvelope: vi.fn(async () =>
        fullEnvelope({
          status: 'PENDING',
          recipients: [
            recipient({
              id: 1,
              signingStatus: 'SIGNED',
              sendStatus: 'SENT',
              signedAt: '2026-12-02T09:00:00.000Z',
            }),
            recipient({ id: 2, email: 'b@example.com', name: '', sendStatus: 'SENT' }),
          ],
        }),
      ),
    });
    const r = await getEnvelope.handler(
      ctx(client),
      parse(getEnvelope, { envelopeId: 'envelope_abc' }),
    );
    expect(text(r)).toContain('Status: PENDING  |  1/2 signed');
    expect(text(r)).toContain('b@example.com — SIGNER, NOT_SIGNED, sent');
    expect(r.structuredContent).toMatchObject({
      status: 'PENDING',
      recipients: [{ signingStatus: 'SIGNED' }, { id: 2 }],
    });
  });

  it('shows why a recipient rejected the document', async () => {
    const client = mockClient({
      getEnvelope: vi.fn(async () =>
        fullEnvelope({
          status: 'REJECTED',
          recipients: [recipient({ signingStatus: 'REJECTED', rejectionReason: 'Wrong price' })],
        }),
      ),
    });
    const r = await getEnvelope.handler(ctx(client), parse(getEnvelope, { envelopeId: 'e' }));
    expect(text(r)).toContain('REJECTED (reason: Wrong price)');
    expect(r.structuredContent).toMatchObject({ recipients: [{ rejectionReason: 'Wrong price' }] });
  });

  it('rejects an empty id at the schema', () => {
    expect(() => getEnvelope.inputSchema.parse({ envelopeId: '  ' })).toThrow();
  });
});

describe('documenso_list_templates', () => {
  it('lists templates with recipient slots', async () => {
    const tpl = fullEnvelope({
      id: 'envelope_tpl',
      type: 'TEMPLATE',
      title: 'Mutual NDA',
      recipients: [recipient({ id: 7, name: 'Client', email: '', signingOrder: 1 })],
    });
    const client = mockClient({ listEnvelopes: vi.fn(async () => envelopeList([tpl])) });
    const r = await listTemplates.handler(ctx(client), parse(listTemplates, {}));
    expect(client.listEnvelopes).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TEMPLATE' }),
    );
    expect(text(r)).toContain('Mutual NDA | id: envelope_tpl | slots: #7 SIGNER "Client"');
    expect(r.structuredContent).toMatchObject({
      templates: [{ recipientSlots: [{ templateRecipientId: 7 }] }],
    });
  });
});

describe('documenso_create_from_template', () => {
  const template = fullEnvelope({
    id: 'envelope_tpl',
    type: 'TEMPLATE',
    title: 'Mutual NDA',
    recipients: [
      recipient({ id: 11, signingOrder: 2, name: 'Second' }),
      recipient({ id: 10, signingOrder: 1, name: 'First' }),
    ],
  });

  it('fills slots in signing order, never distributes, and prefills fields', async () => {
    const client = mockClient({ getEnvelope: vi.fn(async () => template) });
    const r = await createFromTemplate.handler(
      ctx(client),
      parse(createFromTemplate, {
        templateId: 'envelope_tpl',
        title: 'NDA for Alex',
        recipients: [{ email: 'alex@example.com', name: 'Alex' }],
        prefillFields: [{ id: 3, type: 'text', value: 'Acme' }],
      }),
    );
    expect(r.isError).toBeUndefined();
    const payload = client.useTemplate.mock.calls[0]![0] as Record<string, unknown>;
    expect(payload.distributeDocument).toBe(false);
    expect(payload.recipients).toEqual([{ id: 10, email: 'alex@example.com', name: 'Alex' }]);
    expect(payload.override).toEqual({ title: 'NDA for Alex' });
    expect(payload.prefillFields).toEqual([{ id: 3, type: 'text', value: 'Acme' }]);
    expect(text(r)).toMatch(/DRAFT.*Nothing has been sent/);
    expect(text(r)).toContain('1 template slot(s) were left');
    expect(client.distributeEnvelope).not.toHaveBeenCalled();
  });

  it('honours explicit templateRecipientId', async () => {
    const client = mockClient({ getEnvelope: vi.fn(async () => template) });
    await createFromTemplate.handler(
      ctx(client),
      parse(createFromTemplate, {
        templateId: 'envelope_tpl',
        recipients: [
          { email: 'b@example.com', templateRecipientId: 11 },
          { email: 'a@example.com' },
        ],
      }),
    );
    const payload = client.useTemplate.mock.calls[0]![0] as { recipients: unknown[] };
    expect(payload.recipients).toEqual([
      { id: 11, email: 'b@example.com' },
      { id: 10, email: 'a@example.com' },
    ]);
  });

  it('refuses more recipients than slots, unknown slots, and non-templates', async () => {
    const client = mockClient({ getEnvelope: vi.fn(async () => template) });
    const tooMany = await createFromTemplate.handler(
      ctx(client),
      parse(createFromTemplate, {
        templateId: 'envelope_tpl',
        recipients: [
          { email: 'a@example.com' },
          { email: 'b@example.com' },
          { email: 'c@example.com' },
        ],
      }),
    );
    expect(tooMany.isError).toBe(true);
    const badSlot = await createFromTemplate.handler(
      ctx(client),
      parse(createFromTemplate, {
        templateId: 'envelope_tpl',
        recipients: [{ email: 'a@example.com', templateRecipientId: 99 }],
      }),
    );
    expect(text(badSlot)).toMatch(/not a slot/);

    const doc = mockClient();
    const notTpl = await createFromTemplate.handler(
      ctx(doc),
      parse(createFromTemplate, {
        templateId: 'envelope_abc',
        recipients: [{ email: 'a@example.com' }],
      }),
    );
    expect(text(notTpl)).toMatch(/not a template/);
    expect(client.useTemplate).not.toHaveBeenCalled();
  });

  it('rejects invalid emails at the schema', () => {
    expect(() =>
      createFromTemplate.inputSchema.parse({ templateId: 't', recipients: [{ email: 'nope' }] }),
    ).toThrow();
  });
});

describe('documenso_create_from_pdf', () => {
  it('uploads a real PDF as a draft with a signature field per signer', async () => {
    const file = join(dir, 'contract.pdf');
    await writeFile(file, PDF_BYTES);
    const client = mockClient();
    const r = await createFromPdf.handler(
      ctx(client),
      parse(createFromPdf, {
        filePath: file,
        title: 'Contract',
        recipients: [
          { email: 'a@example.com', name: 'A' },
          { email: 'cc@example.com', role: 'CC' },
        ],
      }),
    );
    expect(r.isError).toBeUndefined();
    const [payload, files] = client.createEnvelope.mock.calls[0]! as [
      { type: string; recipients: { fields?: unknown[] }[] },
      { name: string }[],
    ];
    expect(payload.type).toBe('DOCUMENT');
    expect(payload.recipients[0]!.fields).toHaveLength(1);
    expect(payload.recipients[1]!.fields).toBeUndefined();
    expect(files[0]!.name).toBe('contract.pdf');
    expect(text(r)).toMatch(/DRAFT.*Nothing has been sent/);
    expect(client.distributeEnvelope).not.toHaveBeenCalled();
  });

  it('refuses a missing file, a non-PDF, a fake PDF and a file over 10 MB', async () => {
    const client = mockClient();
    const base = { title: 'X', recipients: [{ email: 'a@example.com' }] };

    const missing = await createFromPdf.handler(
      ctx(client),
      parse(createFromPdf, { ...base, filePath: join(dir, 'nope.pdf') }),
    );
    expect(text(missing)).toMatch(/File not found/);

    const txt = join(dir, 'notes.txt');
    await writeFile(txt, 'hello');
    expect(
      text(
        await createFromPdf.handler(ctx(client), parse(createFromPdf, { ...base, filePath: txt })),
      ),
    ).toMatch(/not a \.pdf/);

    const fake = join(dir, 'fake.pdf');
    await writeFile(fake, 'not really a pdf');
    expect(
      text(
        await createFromPdf.handler(ctx(client), parse(createFromPdf, { ...base, filePath: fake })),
      ),
    ).toMatch(/not a valid PDF/);

    const big = join(dir, 'big.pdf');
    await writeFile(
      big,
      Buffer.concat([Buffer.from(PDF_BYTES), Buffer.alloc(10 * 1024 * 1024 + 1)]),
    );
    expect(
      text(
        await createFromPdf.handler(ctx(client), parse(createFromPdf, { ...base, filePath: big })),
      ),
    ).toMatch(/limit is 10 MB/);

    expect(client.createEnvelope).not.toHaveBeenCalled();
  });

  it('is disabled in hosted mode', async () => {
    const client = mockClient();
    const r = await createFromPdf.handler(
      ctx(client, 'hosted'),
      parse(createFromPdf, {
        filePath: '/etc/passwd.pdf',
        title: 'x',
        recipients: [{ email: 'a@example.com' }],
      }),
    );
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/turned off on the hosted server/);
  });
});

describe('documenso_send_envelope', () => {
  it('refuses without confirm and does not send', async () => {
    const client = mockClient();
    const r = await sendEnvelope.handler(
      ctx(client),
      parse(sendEnvelope, { envelopeId: 'envelope_abc' }),
    );
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/confirmation required.*signer@example.com/);
    expect(client.distributeEnvelope).not.toHaveBeenCalled();
  });

  it('refuses a non-draft even with confirm', async () => {
    const client = mockClient({
      getEnvelope: vi.fn(async () => fullEnvelope({ status: 'PENDING' })),
    });
    const r = await sendEnvelope.handler(
      ctx(client),
      parse(sendEnvelope, { envelopeId: 'envelope_abc', confirm: true }),
    );
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/PENDING, not a DRAFT/);
    expect(client.distributeEnvelope).not.toHaveBeenCalled();
  });

  it('refuses a draft with no recipients, and templates', async () => {
    const noRecipients = mockClient({
      getEnvelope: vi.fn(async () => fullEnvelope({ recipients: [] })),
    });
    expect(
      text(
        await sendEnvelope.handler(
          ctx(noRecipients),
          parse(sendEnvelope, { envelopeId: 'e', confirm: true }),
        ),
      ),
    ).toMatch(/no recipients/);
    const tpl = mockClient({ getEnvelope: vi.fn(async () => fullEnvelope({ type: 'TEMPLATE' })) });
    expect(
      text(
        await sendEnvelope.handler(
          ctx(tpl),
          parse(sendEnvelope, { envelopeId: 'e', confirm: true }),
        ),
      ),
    ).toMatch(/template/);
    expect(noRecipients.distributeEnvelope).not.toHaveBeenCalled();
    expect(tpl.distributeEnvelope).not.toHaveBeenCalled();
  });

  it('sends a confirmed draft', async () => {
    const client = mockClient();
    const r = await sendEnvelope.handler(
      ctx(client),
      parse(sendEnvelope, { envelopeId: 'envelope_abc', confirm: true }),
    );
    expect(r.isError).toBeUndefined();
    expect(client.distributeEnvelope).toHaveBeenCalledWith('envelope_abc');
    expect(r.structuredContent).toMatchObject({ status: 'PENDING' });
  });
});

describe('documenso_send_envelope result', () => {
  it('does not claim success when Documenso reports success: false', async () => {
    const client = mockClient({
      distributeEnvelope: vi.fn(async () => ({ success: false, id: 'e', recipients: [] })),
    });
    const r = await sendEnvelope.handler(
      ctx(client),
      parse(sendEnvelope, { envelopeId: 'e', confirm: true }),
    );
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/did not confirm/);
  });
});

describe('documenso_download_signed', () => {
  it('refuses an incomplete document and downloads nothing', async () => {
    const client = mockClient({
      getEnvelope: vi.fn(async () => fullEnvelope({ status: 'PENDING' })),
    });
    const r = await downloadSigned.handler(
      ctx(client),
      parse(downloadSigned, { envelopeId: 'envelope_abc' }),
    );
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/not COMPLETED.*signer@example.com/);
    expect(client.downloadEnvelopeItem).not.toHaveBeenCalled();
  });

  it('does not say it is waiting on people when the document was rejected', async () => {
    const client = mockClient({
      getEnvelope: vi.fn(async () => fullEnvelope({ status: 'REJECTED' })),
    });
    const r = await downloadSigned.handler(
      ctx(client),
      parse(downloadSigned, { envelopeId: 'envelope_abc' }),
    );
    expect(text(r)).toMatch(/REJECTED, not COMPLETED/);
    expect(text(r)).not.toMatch(/waiting on/);
  });

  it('saves the signed PDF and never overwrites', async () => {
    const client = mockClient({
      getEnvelope: vi.fn(async () => fullEnvelope({ status: 'COMPLETED', title: 'NDA: Acme/Co' })),
    });
    const first = await downloadSigned.handler(
      ctx(client),
      parse(downloadSigned, { envelopeId: 'envelope_abc' }),
    );
    const second = await downloadSigned.handler(
      ctx(client),
      parse(downloadSigned, { envelopeId: 'envelope_abc' }),
    );
    expect(first.isError).toBeUndefined();
    expect(client.downloadEnvelopeItem).toHaveBeenCalledWith('item_1', 'signed');
    const names = (await readdir(dir)).sort();
    expect(names).toEqual(['NDA- Acme-Co - signed (2).pdf', 'NDA- Acme-Co - signed.pdf']);
    expect(await readFile(join(dir, names[1]!))).toEqual(Buffer.from(PDF_BYTES));
    expect(text(second)).toContain('(2).pdf');
  });

  it('is disabled in hosted mode', async () => {
    const r = await downloadSigned.handler(
      ctx(mockClient(), 'hosted'),
      parse(downloadSigned, { envelopeId: 'e' }),
    );
    expect(text(r)).toMatch(/turned off on the hosted server/);
  });

  it('makes safe file names', () => {
    expect(safeFileName('../../etc/passwd')).toBe('etc-passwd');
    expect(safeFileName('   ')).toBe('document');
  });
});

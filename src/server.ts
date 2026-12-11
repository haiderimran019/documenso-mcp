import { homedir } from 'node:os';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { DocumensoClient, type DocumensoApi } from './client/documenso.js';
import type { Mode, ToolContext } from './tools/shared.js';
import { tools } from './tools/index.js';
import { VERSION } from './version.js';

export const SERVER_NAME = 'documenso-mcp';

export interface CreateServerOptions {
  client: DocumensoApi;
  mode?: Mode;
  downloadDir?: string;
}

const INSTRUCTIONS =
  'Unofficial Documenso MCP server (not affiliated with Documenso). Tools work on e-signature documents ' +
  '("envelopes") and templates. Creating drafts never sends email. documenso_send_envelope emails real people: ' +
  'always show the user the title and recipients and get an explicit yes before calling it with confirm: true.';

/** Builds an MCP server with all Documenso tools registered. */
export function createServer(options: CreateServerOptions): McpServer {
  const ctx: ToolContext = {
    client: options.client,
    mode: options.mode ?? 'local',
    downloadDir: options.downloadDir ?? join(homedir(), 'Downloads'),
  };

  const server = new McpServer(
    { name: SERVER_NAME, title: 'Documenso (unofficial)', version: VERSION },
    { instructions: INSTRUCTIONS },
  );

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema,
        annotations: { title: tool.title, ...tool.annotations },
      },
      // Each tool validates its own input type; the cast bridges the tuple-of-tools union.
      (async (input: unknown) =>
        (tool.handler as (c: ToolContext, i: unknown) => ReturnType<typeof tool.handler>)(
          ctx,
          input,
        )) as never,
    );
  }
  return server;
}

export function createClient(apiToken: string, baseUrl: string): DocumensoClient {
  return new DocumensoClient({ apiToken, baseUrl });
}

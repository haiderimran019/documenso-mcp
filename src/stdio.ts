#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { checkConnection } from './check.js';
import { ConfigError, loadConfig } from './config.js';
import { createClient, createServer } from './server.js';

// stdout is the MCP channel: only ever write diagnostics to stderr.
async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`documenso-mcp: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }

  const client = createClient(config.apiToken, config.baseUrl);

  if (process.argv.includes('--check')) {
    const { ok, message } = await checkConnection(client, client.baseUrl);
    console.error(`documenso-mcp: ${message}`);
    process.exitCode = ok ? 0 : 1;
    return;
  }

  serveStdio(() => createServer({ client, mode: 'local' }), {
    onerror: (error) => console.error(`documenso-mcp: ${error.message}`),
  });
}

void main();

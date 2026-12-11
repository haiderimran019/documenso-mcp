#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { ConfigError, loadConfig } from './config.js';
import { createClient, createServer } from './server.js';

// stdout is the MCP channel: only ever write diagnostics to stderr.
function main(): void {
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
  serveStdio(() => createServer({ client, mode: 'local' }), {
    onerror: (error) => console.error(`documenso-mcp: ${error.message}`),
  });
}

main();

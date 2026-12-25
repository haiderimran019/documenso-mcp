# Development

```bash
npm ci
npm run build
npm test                     # unit tests, no Documenso needed
npm run lint
npm run format:check
npm run typecheck
npm run inspect              # MCP Inspector in the browser; reads .env
npm run start:http           # hosted (HTTP) mode on port 8080
npm run build:mcpb           # Claude Desktop bundle
npm run test:integration     # full flow against a LOCAL Documenso; reads .env
npm run test:integration:ci  # same, but starts a throwaway Documenso in Docker first (as CI does)
```

Copy `.env.example` to `.env` for local testing. The integration tests refuse to run unless
`DOCUMENSO_BASE_URL` points at `localhost`.

- `src/client/` talks to the Documenso API and checks every response with Zod.
- `src/tools/` holds one file per tool.
- `src/stdio.ts` is the local server, `src/http.ts` the hosted one.

See also the [manual test checklist](manual-tests.md) and the [demo script](demo-script.md).

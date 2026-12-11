# Changelog

All notable changes to this project are documented here. Format:
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [0.1.0] - 2026-12-11

First public release. Unofficial; not affiliated with Documenso.

### Hosted mode and release tooling

- Hosted Streamable HTTP server (`dist/http.js`, `Dockerfile`): stateless, per-request
  `X-Documenso-Token`, allowlisted `X-Documenso-Base-URL`, `/health`, body size limit, per-IP rate
  limit, locked-down CORS, Host-header checks. File tools are disabled in hosted mode.
- `server.json` for the MCP Registry; tag-triggered publish workflow (npm, Registry, GitHub release
  with `.mcpb`).
- CI: lint, format, typecheck, build and unit tests on Node 20/22/24; integration tests against a
  throwaway self-hosted Documenso in Docker; `.mcpb` build.

### Added

- Seven tools for the Documenso API v2: `documenso_list_envelopes`, `documenso_get_envelope`,
  `documenso_list_templates`, `documenso_create_from_template`, `documenso_create_from_pdf`,
  `documenso_send_envelope`, `documenso_download_signed`.
- Works with Documenso cloud and self-hosted (`DOCUMENSO_BASE_URL`).
- Safety: creating drafts never sends; sending needs `confirm: true` and only works on drafts;
  downloads never overwrite files; the API token never appears in logs or errors.
- stdio server for Claude Code, Claude Desktop, Cursor and other MCP clients (`npx -y @haiderimran019/documenso-mcp`).
- One-click Claude Desktop bundle (`.mcpb`).
- Hosted mode over Streamable HTTP with per-request tokens (`X-Documenso-Token`), rate limiting
  and a Dockerfile.
- Listed on the official MCP Registry as `io.github.haiderimran019/documenso`.

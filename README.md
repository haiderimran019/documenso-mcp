# Documenso MCP server (unofficial)

Let Claude and other AI assistants list, prepare, send and download e-signature documents in
[Documenso](https://documenso.com), cloud or self-hosted.

> **Unofficial.** This is a community project. It is not affiliated with, endorsed by, or supported
> by Documenso.

[![CI](https://github.com/haiderimran019/documenso-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/haiderimran019/documenso-mcp/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@haiderimran019/documenso-mcp)](https://www.npmjs.com/package/@haiderimran019/documenso-mcp)
License: MIT

## Install in 30 seconds

You need a Documenso API token ([how to get one](#get-a-documenso-api-token)) and
[Node.js](https://nodejs.org) 20 or newer.

### Claude Code

```bash
claude mcp add documenso --env DOCUMENSO_API_TOKEN=your_token -- npx -y @haiderimran019/documenso-mcp
```

Self-hosted Documenso? Add `--env DOCUMENSO_BASE_URL=https://your-server/api/v2` before the `--`.
Check it with `claude mcp list`.

### Claude Desktop (one click)

1. Download `documenso-mcp-<version>.mcpb` from the
   [latest release](https://github.com/haiderimran019/documenso-mcp/releases/latest).
2. Double-click it. Claude Desktop opens an install screen.
3. Paste your API token. Leave the API URL as is, unless you self-host.

<details>
<summary>Or edit the config file by hand</summary>

Open Claude Desktop > Settings > Developer > Edit Config, and add:

```json
{
  "mcpServers": {
    "documenso": {
      "command": "npx",
      "args": ["-y", "@haiderimran019/documenso-mcp"],
      "env": {
        "DOCUMENSO_API_TOKEN": "your_token",
        "DOCUMENSO_BASE_URL": "https://app.documenso.com/api/v2"
      }
    }
  }
}
```

Restart Claude Desktop.

</details>

### Cursor

Add to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "documenso": {
      "command": "npx",
      "args": ["-y", "@haiderimran019/documenso-mcp"],
      "env": { "DOCUMENSO_API_TOKEN": "your_token" }
    }
  }
}
```

### Anything else

Any MCP client that runs stdio servers: command `npx -y @haiderimran019/documenso-mcp`, with the
environment variables below.

## What you can ask

- "List my Documenso drafts."
- "Has Priya signed the NDA yet?"
- "Create a draft NDA from my Mutual NDA template for alex@example.com."
- "Make a draft from ~/Documents/offer.pdf for jo@example.com, titled Offer letter."
- "Send it." (Claude shows you the recipients and asks first.)
- "Download the signed contract."

## Tools

| Tool                             | What it does                                                                           | Changes anything?           |
| -------------------------------- | -------------------------------------------------------------------------------------- | --------------------------- |
| `documenso_list_envelopes`       | List documents, filter by status (DRAFT, PENDING, COMPLETED, REJECTED, CANCELLED)      | No                          |
| `documenso_get_envelope`         | One document's status and each recipient's signed / sent / opened status               | No                          |
| `documenso_list_templates`       | Templates with their ids and recipient slots                                           | No                          |
| `documenso_create_from_template` | New **draft** from a template, with recipients and optional prefilled fields           | Creates a draft, sends none |
| `documenso_create_from_pdf`      | New **draft** from a local PDF (under 10 MB); adds a signature box per signer          | Creates a draft, sends none |
| `documenso_send_envelope`        | Sends a draft for signing. **Emails real people.** Needs `confirm: true`, drafts only  | Yes, sends emails           |
| `documenso_download_signed`      | Saves the signed PDF of a completed document (default `~/Downloads`), never overwrites | Writes a file locally       |

## Configuration

| Variable              | Required | Default                            |
| --------------------- | -------- | ---------------------------------- |
| `DOCUMENSO_API_TOKEN` | Yes      |                                    |
| `DOCUMENSO_BASE_URL`  | No       | `https://app.documenso.com/api/v2` |

### Get a Documenso API token

1. Sign in to Documenso (cloud, or your own server).
2. Open your team, then **Team Settings > API Tokens**.
3. Enter a name, pick an expiry, and click **Create token**.
4. Copy it right away. Documenso shows it only once.

On Documenso cloud, API access needs a paid plan. Self-hosting is free (see below).

### Self-hosted Documenso

Set `DOCUMENSO_BASE_URL` to your server's API, ending in `/api/v2`, for example
`https://sign.example.com/api/v2`, or `http://localhost:3000/api/v2` for a local Docker setup. To run
Documenso yourself, follow the
[Docker Compose guide](https://docs.documenso.com/docs/self-hosting/deployment/docker-compose).

## Troubleshooting

| You see                                          | Fix                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `DOCUMENSO_API_TOKEN is not set`                 | Add the token to your client config (see Install).                                                                              |
| `Documenso rejected the API token (401)`         | The token is wrong, expired or deleted. Create a new one. Paste it without quotes and without `Bearer`.                         |
| `Not found (404)` or `response that is not JSON` | Wrong base URL. It must end with `/api/v2`, e.g. `http://localhost:3000/api/v2`, not `http://localhost:3000`.                   |
| `Could not reach Documenso`                      | The server is down or the URL is wrong. Open the URL in a browser to check.                                                     |
| `did not respond within 30 seconds`              | Documenso is slow or unreachable. Try again; for self-hosted, check `docker compose logs documenso`.                            |
| `rate limit hit (429)`                           | Wait a minute and retry.                                                                                                        |
| Tools don't appear in Claude                     | Run `claude mcp list` (Claude Code) or check Settings > Developer logs (Claude Desktop). Make sure `node -v` shows 20 or newer. |

## Security

- Your token stays on your computer. It is only sent to the Documenso server you configure. It is
  never logged or included in error messages.
- Creating drafts never sends email. Sending always needs explicit confirmation (`confirm: true`)
  and only works on drafts.
- `documenso_download_signed` writes only to the folder you choose (default `~/Downloads`) and never
  overwrites files.
- Report security issues privately via
  [GitHub security advisories](https://github.com/haiderimran019/documenso-mcp/security/advisories/new).

## Hosted version (beta)

A hosted endpoint serves the same tools over Streamable HTTP, so nothing needs installing. You send
your own token with each request in the `X-Documenso-Token` header; it is never stored. The PDF
upload and download tools are turned off there, because they work with local files.

```bash
claude mcp add --transport http documenso-hosted https://<hosted-url>/mcp --header "X-Documenso-Token: your_token"
```

Self-hosted Documenso: add `--header "X-Documenso-Base-URL: https://your-server/api/v2"`. The server
only accepts base URLs its operator has allowlisted, so it can't be used to reach arbitrary hosts.
Claude on the web and mobile need OAuth sign-in, which is not supported yet.

### Run the hosted server yourself

```bash
docker build -t documenso-mcp .
docker run -p 8080:8080 -e ALLOWED_HOSTS=mcp.example.com documenso-mcp
```

| Variable                      | Default                                       | Purpose                                                                   |
| ----------------------------- | --------------------------------------------- | ------------------------------------------------------------------------- |
| `PORT` / `HOST`               | `8080` / `127.0.0.1` (Docker: `0.0.0.0`)      | Where to listen                                                           |
| `ALLOWED_HOSTS`               | none (localhost only when bound to 127.0.0.1) | Host-header allowlist (DNS-rebinding protection); set to your domain      |
| `ALLOWED_ORIGINS`             | none                                          | Browser origins allowed by CORS (MCP clients don't need any)              |
| `ALLOWED_DOCUMENSO_BASE_URLS` | cloud only                                    | Extra Documenso API URLs callers may pick with `X-Documenso-Base-URL`     |
| `RATE_LIMIT_PER_MINUTE`       | `60`                                          | Requests per minute per client IP                                         |
| `TRUST_PROXY`                 | off                                           | Set to `1` behind one proxy (Render, Railway, Fly) so limits see real IPs |
| `JSON_LIMIT`                  | `1mb`                                         | Max request body                                                          |

Endpoints: `POST /mcp` (stateless Streamable HTTP) and `GET /health`. The server holds no secrets
and never logs tokens or request bodies.

## Development

```bash
npm install
npm run build
npm test                  # unit tests (no Documenso needed)
npm run test:integration  # full flow against a LOCAL Documenso; needs .env
npm run test:integration:ci  # same, but starts a throwaway Documenso in Docker first (as CI does)
npm run inspect           # MCP Inspector in the browser; reads .env
npm run build:mcpb        # Claude Desktop bundle
npm run start:http        # hosted (HTTP) mode on port 8080
```

Copy `.env.example` to `.env` for local testing. Integration tests refuse to run unless
`DOCUMENSO_BASE_URL` points at `localhost`. See [docs/manual-tests.md](docs/manual-tests.md).

## License

MIT. "Documenso" is a trademark of its owner and is used here only to describe compatibility.

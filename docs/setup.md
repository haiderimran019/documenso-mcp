# Setup

You need [Node.js](https://nodejs.org) 20 or newer and a Documenso API token.

## Settings

| Variable              | Required | Default                            |
| --------------------- | -------- | ---------------------------------- |
| `DOCUMENSO_API_TOKEN` | Yes      |                                    |
| `DOCUMENSO_BASE_URL`  | No       | `https://app.documenso.com/api/v2` |

## Get a Documenso API token

1. Sign in to Documenso (cloud, or your own server).
2. Open your team, then **Team Settings > API Tokens**.
3. Enter a name, pick an expiry, and click **Create token**.
4. Copy it right away. Documenso shows it only once.

On Documenso cloud, API access needs a paid plan. Self-hosting is free (see below).

## Self-hosted Documenso

Set `DOCUMENSO_BASE_URL` to your server's API, ending in `/api/v2`, for example
`https://sign.example.com/api/v2`, or `http://localhost:3000/api/v2` for a local Docker setup. To run
Documenso yourself, follow the
[Docker Compose guide](https://docs.documenso.com/docs/self-hosting/deployment/docker-compose).

## Claude Code

```bash
claude mcp add documenso --env DOCUMENSO_API_TOKEN=your_token -- npx -y @haiderimran019/documenso-mcp
```

Self-hosted? Add `--env DOCUMENSO_BASE_URL=https://your-server/api/v2` before the `--`. Check it with
`claude mcp list`.

## Claude Desktop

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

There is also a one-click bundle (`.mcpb`). It is not on the releases page yet, so build it from a
clone of this repo with `npm ci` and `npm run build:mcpb`, then double-click the file.

## Cursor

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

## Any other MCP client

Run `npx -y @haiderimran019/documenso-mcp` as a stdio server, with the settings above as environment
variables.

## Test your token and URL

`--check` makes one read-only request and prints what it found. It exits with code 0 if the
connection works and 1 if it does not. It is newer than npm version 0.1.0, so run it from a clone:

```bash
npm ci
npm run build
DOCUMENSO_API_TOKEN=your_token node dist/stdio.js --check
```

## Troubleshooting

| You see                                          | Fix                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `DOCUMENSO_API_TOKEN is not set`                 | Add the token to your client config (see above).                                                                                |
| `Documenso rejected the API token (401)`         | The token is wrong, expired or deleted. Create a new one. Paste it without quotes and without `Bearer`.                         |
| `Not found (404)` or `response that is not JSON` | Wrong base URL. It must end with `/api/v2`, e.g. `http://localhost:3000/api/v2`, not `http://localhost:3000`.                   |
| `Could not reach Documenso`                      | The server is down or the URL is wrong. Open the URL in a browser to check.                                                     |
| `did not respond within 30 seconds`              | Documenso is slow or unreachable. Try again; for self-hosted, check `docker compose logs documenso`.                            |
| `rate limit hit (429)`                           | Wait a minute and retry.                                                                                                        |
| Tools don't appear in Claude                     | Run `claude mcp list` (Claude Code) or check Settings > Developer logs (Claude Desktop). Make sure `node -v` shows 20 or newer. |

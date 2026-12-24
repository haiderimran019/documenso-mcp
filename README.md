# Documenso MCP server (unofficial)

Lets AI apps such as Claude and Cursor list, prepare, send and download e-signature documents in
[Documenso](https://documenso.com), on the cloud or on your own server.

> **Unofficial.** This is a community project. It is not affiliated with, endorsed by, or supported
> by Documenso.

On npm: [@haiderimran019/documenso-mcp](https://www.npmjs.com/package/@haiderimran019/documenso-mcp)

![The seven tools in MCP Inspector, with a list of two sample documents](docs/screenshot.png)

_The server in MCP Inspector, connected to a local test server with made-up documents._

## What you can do

Ask in plain words:

- "Has Priya signed the NDA yet?"
- "List my Documenso drafts."
- "Create a draft NDA from my Mutual NDA template for alex@example.com."
- "Make a draft from ~/Documents/offer.pdf for jo@example.com, titled Offer letter."
- "Send it." The server refuses until you confirm the recipients.
- "Download the signed contract."

## How it works

MCP (Model Context Protocol) is a standard way for AI apps to use outside tools. This server offers
[seven tools](docs/tools.md). Each one calls the Documenso API with your token, checks the reply, and
returns a short text answer.

- Drafts never send email. Only drafts can be sent, and only with an explicit confirmation.
- Your token goes only to the Documenso server you choose. It is removed from error messages.
- Downloads never overwrite a file.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer and an
[API token](docs/setup.md#get-a-documenso-api-token). For Claude Code:

```bash
claude mcp add documenso --env DOCUMENSO_API_TOKEN=your_token -- npx -y @haiderimran019/documenso-mcp
```

[Setup](docs/setup.md) covers Claude Desktop, Cursor, self-hosted Documenso and common errors.

To work on the code, clone this repo and run:

```bash
npm ci
npm run build
npm test
DOCUMENSO_API_TOKEN=your_token node dist/stdio.js --check  # tests your token and URL
```

More: [development](docs/development.md), [running it as a web server](docs/deploy.md),
[changelog](CHANGELOG.md).

## Limits

- Documenso cloud needs a paid plan for API access. Self-hosting is free.
- PDFs must be under 10 MB. New signature boxes go at the bottom of page 1; move them in Documenso if
  needed.
- `--check` and the latest fixes are in this repo but not yet in npm version 0.1.0.
- Hosted mode has no public instance and no OAuth sign-in.

Found a security problem? Please
[report it privately](https://github.com/haiderimran019/documenso-mcp/security/advisories/new).

## License

[MIT](LICENSE). "Documenso" is a trademark of its owner and is used here only to describe
compatibility.

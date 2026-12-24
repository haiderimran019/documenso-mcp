# Hosted (HTTP) server

The same tools can run over Streamable HTTP, so callers do not install anything. This project does
not run a public instance: you run your own. Each caller sends their own token in the
`X-Documenso-Token` header, and the server never stores it. The PDF upload and download tools are
turned off here, because they work with local files.

```bash
claude mcp add --transport http documenso-hosted https://<hosted-url>/mcp --header "X-Documenso-Token: your_token"
```

Self-hosted Documenso: add `--header "X-Documenso-Base-URL: https://your-server/api/v2"`. The server
only accepts base URLs its operator has allowlisted, so it can't be used to reach arbitrary hosts.
Claude on the web and mobile need OAuth sign-in, which is not supported yet.

## Run it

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

## Deploy it

The server is a stateless Docker image with no secrets of its own: every request brings its own
`X-Documenso-Token`. Any host that runs a Dockerfile works. All three below need a payment card on file
even on their smallest tiers.

|                | Render                                                            | Railway                                 | Fly.io                                                      |
| -------------- | ----------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------- |
| Deploy from    | GitHub repo (auto-detects `Dockerfile`)                           | GitHub repo (auto-detects `Dockerfile`) | `fly launch` / `fly deploy` CLI                             |
| Free option    | Free web service, sleeps after ~15 min idle (cold start ~30–60 s) | Trial credit, then usage-based          | No free tier for new orgs; pay-as-you-go, can scale to zero |
| Always-on cost | Starter instance (~$7/mo)                                         | ~$5/mo usage minimum                    | Small shared VM, a few $/mo                                 |
| HTTPS + domain | Automatic                                                         | Automatic                               | Automatic                                                   |
| Best for       | Simplest click-through setup                                      | Fast deploys, good logs                 | Global regions, scale to zero                               |

Check each provider's pricing page before choosing; prices and free tiers change.

### Settings for any provider

- Port: the image listens on `8080` (`PORT` is honoured if the platform sets it).
- `ALLOWED_HOSTS=<your-app-domain>` (e.g. `documenso-mcp.onrender.com`). Without it, Host-header
  protection is off when bound to `0.0.0.0`.
- `TRUST_PROXY=1` so rate limiting sees the real client IP behind the platform's proxy.
- Optional: `ALLOWED_DOCUMENSO_BASE_URLS` for self-hosted Documenso instances you want to allow.
- Health check path: `/health`.
- Do not enable request-body or header logging on the platform: headers carry users' tokens.

#### Render

New > Web Service > connect the GitHub repo > Runtime: Docker > add the env vars above > Health
check path `/health`.

#### Railway

New Project > Deploy from GitHub repo > Variables: add the env vars above > Settings > Networking >
Generate Domain.

#### Fly.io

```bash
fly launch --no-deploy            # detects the Dockerfile; set internal_port = 8080
fly secrets set ALLOWED_HOSTS=<app>.fly.dev TRUST_PROXY=1
fly deploy
```

### After deploying

```bash
curl https://<your-host>/health
claude mcp add --transport http documenso-hosted https://<your-host>/mcp \
  --header "X-Documenso-Token: your_token"
```

Then add the endpoint to `server.json` as a remote and bump the version before republishing:

```json
"remotes": [
  {
    "type": "streamable-http",
    "url": "https://<your-host>/mcp",
    "headers": [
      { "name": "X-Documenso-Token", "description": "Your Documenso API token", "isRequired": true, "isSecret": true },
      { "name": "X-Documenso-Base-URL", "description": "Self-hosted Documenso API URL (must be allowlisted by the server)", "isRequired": false }
    ]
  }
]
```

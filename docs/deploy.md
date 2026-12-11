# Deploying the hosted (HTTP) server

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

## Settings for any provider

- Port: the image listens on `8080` (`PORT` is honoured if the platform sets it).
- `ALLOWED_HOSTS=<your-app-domain>` (e.g. `documenso-mcp.onrender.com`). Without it, Host-header
  protection is off when bound to `0.0.0.0`.
- `TRUST_PROXY=1` so rate limiting sees the real client IP behind the platform's proxy.
- Optional: `ALLOWED_DOCUMENSO_BASE_URLS` for self-hosted Documenso instances you want to allow.
- Health check path: `/health`.
- Do not enable request-body or header logging on the platform: headers carry users' tokens.

### Render

New > Web Service > connect the GitHub repo > Runtime: Docker > add the env vars above > Health
check path `/health`.

### Railway

New Project > Deploy from GitHub repo > Variables: add the env vars above > Settings > Networking >
Generate Domain.

### Fly.io

```bash
fly launch --no-deploy            # detects the Dockerfile; set internal_port = 8080
fly secrets set ALLOWED_HOSTS=<app>.fly.dev TRUST_PROXY=1
fly deploy
```

## After deploying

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

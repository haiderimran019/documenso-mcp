#!/usr/bin/env bash
# Starts a THROWAWAY self-hosted Documenso + Mailpit for integration tests and creates
# an API token for a bot user, without any manual steps.
#
#   scripts/ci-documenso.sh up     # start, bootstrap, write .env.ci
#   scripts/ci-documenso.sh down   # stop and delete all its data
#
# It uses its own compose project ("documenso-ci") and ports (default 3100 / 8125),
# so it never touches another local Documenso. Secrets are generated per run with
# `openssl rand -base64 32` and live only in build/ci-documenso (git-ignored).
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT=documenso-ci
WORK=build/ci-documenso
PORT=${CI_DOCUMENSO_PORT:-3100}
MAILPIT_PORT=${CI_MAILPIT_PORT:-8125}
COMPOSE_URL=https://raw.githubusercontent.com/documenso/documenso/release/docker/production/compose.yml
BOT_EMAIL=ci-bot@documenso.local
BOT_NAME="CI Bot"

dc() { docker compose -p "$PROJECT" --env-file "$WORK/.env" -f "$WORK/compose.yml" -f "$WORK/compose.override.yml" "$@"; }
psql_q() { dc exec -T database sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA -v ON_ERROR_STOP=1' <<<"$1"; }

down() {
  if [ -f "$WORK/.env" ]; then dc down -v --remove-orphans >/dev/null 2>&1 || true; fi
  rm -rf "$WORK" .env.ci
  echo "documenso-ci stopped and removed."
}

up() {
  rm -rf "$WORK" && mkdir -p "$WORK"
  curl -fsSL "$COMPOSE_URL" -o "$WORK/compose.yml"
  cp ci/compose.override.yml "$WORK/compose.override.yml"

  local pg cert_pass
  pg=$(openssl rand -base64 32)
  cert_pass=$(openssl rand -base64 32)
  local pg_url
  pg_url=$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$pg")
  umask 077
  cat >"$WORK/.env" <<EOF
POSTGRES_USER=documenso
POSTGRES_PASSWORD='$pg'
POSTGRES_DB=documenso
NEXT_PRIVATE_DATABASE_URL='postgresql://documenso:$pg_url@database:5432/documenso'
NEXTAUTH_SECRET='$(openssl rand -base64 32)'
NEXT_PRIVATE_ENCRYPTION_KEY='$(openssl rand -base64 32)'
NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY='$(openssl rand -base64 32)'
PORT=$PORT
MAILPIT_PORT=$MAILPIT_PORT
NEXT_PUBLIC_WEBAPP_URL=http://localhost:$PORT
NEXT_PRIVATE_INTERNAL_WEBAPP_URL=http://localhost:$PORT
NEXT_PRIVATE_SMTP_TRANSPORT=smtp-auth
NEXT_PRIVATE_SMTP_HOST=mailpit
NEXT_PRIVATE_SMTP_PORT=1025
NEXT_PRIVATE_SMTP_FROM_NAME=Documenso CI
NEXT_PRIVATE_SMTP_FROM_ADDRESS=noreply@documenso.local
NEXT_PRIVATE_SIGNING_PASSPHRASE='$cert_pass'
EOF
  # Self-signed signing certificate, as in Documenso's "Local Certificate" docs.
  openssl genrsa -out "$WORK/private.key" 2048 2>/dev/null
  openssl req -new -x509 -key "$WORK/private.key" -out "$WORK/certificate.crt" -days 30 \
    -subj "/CN=Documenso CI Signing/O=documenso-mcp CI" 2>/dev/null
  CERT_PASS="$cert_pass" openssl pkcs12 -export -out "$WORK/cert.p12" \
    -inkey "$WORK/private.key" -in "$WORK/certificate.crt" -password env:CERT_PASS
  rm -f "$WORK/private.key" "$WORK/certificate.crt"
  chmod 444 "$WORK/cert.p12" # container runs as uid 1001; throwaway cert only

  dc up -d --quiet-pull 2>&1 | grep -v 'variable is not set' || true

  echo -n "Waiting for Documenso on :$PORT"
  for _ in $(seq 1 120); do
    if curl -fs "http://localhost:$PORT/api/health" | grep -q '"certificate":{"status":"ok"'; then break; fi
    echo -n "."; sleep 3
  done
  echo
  curl -fs "http://localhost:$PORT/api/health" >/dev/null || { dc logs documenso | tail -50; exit 1; }

  # Sign up the bot user through Documenso's own signup route (creates its personal team).
  local password
  password="Ci-$(openssl rand -hex 16)!"
  local status
  status=$(curl -s -o "$WORK/signup.json" -w '%{http_code}' \
    -X POST "http://localhost:$PORT/api/auth/email-password/signup" \
    -H 'Content-Type: application/json' -H "Origin: http://localhost:$PORT" \
    --data "$(node -e 'console.log(JSON.stringify({name:process.argv[1],email:process.argv[2],password:process.argv[3]}))' "$BOT_NAME" "$BOT_EMAIL" "$password")")
  if [ "$status" -ge 300 ]; then echo "Signup failed ($status): $(cat "$WORK/signup.json")" >&2; exit 1; fi

  # Mark verified and create an API token the same way Documenso does: store sha512(token).
  local token hash team_id
  token="api_ci$(openssl rand -hex 16)"
  hash=$(printf '%s' "$token" | openssl dgst -sha512 | awk '{print $NF}')
  team_id=$(psql_q "
    UPDATE \"User\" SET \"emailVerified\" = NOW() WHERE email = '$BOT_EMAIL';
    SELECT t.id FROM \"Team\" t
      JOIN \"Organisation\" o ON o.id = t.\"organisationId\"
      JOIN \"User\" u ON u.id = o.\"ownerUserId\"
     WHERE u.email = '$BOT_EMAIL' ORDER BY t.id LIMIT 1;" | tail -1)
  [ -n "$team_id" ] || { echo "Could not find the bot user's team" >&2; exit 1; }
  psql_q "INSERT INTO \"ApiToken\" (name, token, \"userId\", \"teamId\")
          SELECT 'ci', '$hash', id, $team_id FROM \"User\" WHERE email = '$BOT_EMAIL';" >/dev/null

  # Sanity check: the token works.
  curl -fs -H "Authorization: $token" "http://localhost:$PORT/api/v2/envelope?perPage=1" >/dev/null \
    || { echo "The bootstrap token was rejected" >&2; exit 1; }

  umask 077
  cat >.env.ci <<EOF
DOCUMENSO_API_TOKEN=$token
DOCUMENSO_BASE_URL=http://localhost:$PORT/api/v2
MAILPIT_URL=http://localhost:$MAILPIT_PORT
EOF
  if [ -n "${GITHUB_ENV:-}" ]; then
    echo "::add-mask::$token"
    cat .env.ci >>"$GITHUB_ENV"
  fi
  echo "documenso-ci is up: http://localhost:$PORT (Mailpit http://localhost:$MAILPIT_PORT). Token written to .env.ci"
}

case "${1:-up}" in
  up) up ;;
  down) down ;;
  *) echo "usage: $0 up|down" >&2; exit 2 ;;
esac

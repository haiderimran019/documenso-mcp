#!/usr/bin/env bash
# Builds the one-click Claude Desktop bundle: documenso-mcp-<version>.mcpb
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=$(node -p "require('./package.json').version")
MANIFEST_VERSION=$(node -p "require('./mcpb/manifest.json').version")
if [ "$VERSION" != "$MANIFEST_VERSION" ]; then
  echo "Version mismatch: package.json $VERSION vs mcpb/manifest.json $MANIFEST_VERSION" >&2
  exit 1
fi

STAGE=build/mcpb
OUT="documenso-mcp-$VERSION.mcpb"

npm run build
rm -rf "$STAGE" "$OUT"
mkdir -p "$STAGE/server"

cp -R dist/. "$STAGE/server/"
find "$STAGE/server" -name '*.map' -delete
find "$STAGE/server" -name '*.d.ts' -delete
cp mcpb/manifest.json "$STAGE/manifest.json"
cp assets/icon.png "$STAGE/icon.png"
cp LICENSE "$STAGE/LICENSE"

# Production dependencies only (pinned by the lockfile), bundled inside the .mcpb.
cp package.json package-lock.json "$STAGE/"
(cd "$STAGE" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent)
# Slim package.json for the bundle; "type": "module" is needed for the ESM server files.
node -e "
const p = require('./package.json');
const out = { name: p.name, version: p.version, type: 'module', private: true, dependencies: p.dependencies };
require('fs').writeFileSync('$STAGE/package.json', JSON.stringify(out, null, 2) + '\n');
"
rm -f "$STAGE/package-lock.json"

npx mcpb validate "$STAGE/manifest.json"
npx mcpb pack "$STAGE" "$OUT"
npx mcpb info "$OUT"
echo "Built $OUT"

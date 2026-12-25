import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tools } from '../../src/tools/index.js';
import { VERSION } from '../../src/version.js';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));
const server = JSON.parse(read('server.json'));
const manifest = JSON.parse(read('mcpb/manifest.json'));
const toolNames = tools.map((t) => t.name).sort();

describe('release metadata', () => {
  it('uses one version everywhere', () => {
    expect(VERSION).toBe(pkg.version);
    expect(server.version).toBe(pkg.version);
    expect(server.packages[0].version).toBe(pkg.version);
    expect(manifest.version).toBe(pkg.version);
  });

  it('uses the same package and registry names', () => {
    expect(server.name).toBe(pkg.mcpName);
    expect(server.packages[0].identifier).toBe(pkg.name);
  });

  it('lists every tool in the Claude Desktop bundle and in the docs', () => {
    expect(manifest.tools.map((t: { name: string }) => t.name).sort()).toEqual(toolNames);
    const documented = [...read('docs/tools.md').matchAll(/^\| `(documenso_\w+)`/gm)];
    expect(documented.map((m) => m[1]).sort()).toEqual(toolNames);
  });
});

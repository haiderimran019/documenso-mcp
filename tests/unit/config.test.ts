import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ConfigError, DEFAULT_BASE_URL, loadConfig } from '../../src/config.js';
import { VERSION } from '../../src/version.js';

describe('loadConfig', () => {
  it('requires a token with a helpful message', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({ DOCUMENSO_API_TOKEN: '  ' })).toThrow(/Team Settings > API Tokens/);
  });

  it('defaults to the cloud API and strips trailing slashes', () => {
    expect(loadConfig({ DOCUMENSO_API_TOKEN: 't' }).baseUrl).toBe(DEFAULT_BASE_URL);
    expect(
      loadConfig({ DOCUMENSO_API_TOKEN: 't', DOCUMENSO_BASE_URL: 'http://localhost:3000/api/v2/' })
        .baseUrl,
    ).toBe('http://localhost:3000/api/v2');
  });

  it('rejects bad URLs without echoing the token', () => {
    try {
      loadConfig({ DOCUMENSO_API_TOKEN: 'secret-token', DOCUMENSO_BASE_URL: 'not a url' });
      throw new Error('should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigError);
      expect((err as Error).message).not.toContain('secret-token');
    }
    expect(() => loadConfig({ DOCUMENSO_API_TOKEN: 't', DOCUMENSO_BASE_URL: 'ftp://x' })).toThrow(
      /http/,
    );
  });
});

describe('package metadata', () => {
  it('keeps VERSION in sync with package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    expect(VERSION).toBe(pkg.version);
    expect(pkg.mcpName).toBe('io.github.haiderimran019/documenso');
  });
});

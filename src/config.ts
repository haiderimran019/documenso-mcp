export const DEFAULT_BASE_URL = 'https://app.documenso.com/api/v2';

export interface Config {
  apiToken: string;
  baseUrl: string;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/** Normalises a Documenso API base URL: must be http(s), no trailing slash. */
export function normaliseBaseUrl(raw: string | undefined): string {
  const value = (raw ?? '').trim() || DEFAULT_BASE_URL;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(
      `DOCUMENSO_BASE_URL is not a valid URL: "${value}". ` +
        'Example: https://app.documenso.com/api/v2 or http://localhost:3000/api/v2',
    );
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new ConfigError('DOCUMENSO_BASE_URL must start with http:// or https://');
  }
  return url.toString().replace(/\/+$/, '');
}

/** Reads config from environment variables only. Never logs the token. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const apiToken = (env.DOCUMENSO_API_TOKEN ?? '').trim();
  if (!apiToken) {
    throw new ConfigError(
      'DOCUMENSO_API_TOKEN is not set.\n' +
        'Create a token in Documenso under Team Settings > API Tokens, then set it, for example:\n' +
        '  DOCUMENSO_API_TOKEN=your_token npx -y @haiderimran019/documenso-mcp\n' +
        'Self-hosted? Also set DOCUMENSO_BASE_URL, e.g. http://localhost:3000/api/v2',
    );
  }
  return { apiToken, baseUrl: normaliseBaseUrl(env.DOCUMENSO_BASE_URL) };
}

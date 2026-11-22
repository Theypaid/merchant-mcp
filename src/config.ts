export interface MerchantConfig {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
}

const DEFAULT_BASE_URL = 'https://merchant.theypaid.io';
const DEFAULT_TIMEOUT_MS = 10_000;
// setTimeout turns anything above 2^31-1 ms into 1 ms, so cap well below it.
const MAX_TIMEOUT_MS = 600_000;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): MerchantConfig {
  const apiKey = env.THEYPAID_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('THEYPAID_API_KEY is required');
  }

  const baseUrl = (env.THEYPAID_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(
    /\/+$/,
    '',
  );
  checkBaseUrl(baseUrl);

  const timeoutRaw = env.THEYPAID_TIMEOUT_MS?.trim();
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  if (timeoutRaw) {
    const parsed = Number(timeoutRaw);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_TIMEOUT_MS) {
      throw new Error(
        `THEYPAID_TIMEOUT_MS must be a number of milliseconds from 1 to ${MAX_TIMEOUT_MS}`,
      );
    }
    timeoutMs = parsed;
  }

  return { apiKey, baseUrl, timeoutMs };
}

// The API key travels in a header on every request, so plain http is only
// allowed for a server on this machine.
function checkBaseUrl(baseUrl: string): void {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error(
      `THEYPAID_BASE_URL must be a full URL such as ${DEFAULT_BASE_URL}`,
    );
  }
  const loopback = LOOPBACK_HOSTS.has(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error(
      'THEYPAID_BASE_URL must use https. http is allowed only for localhost.',
    );
  }
  if (url.search || url.hash || url.username || url.password) {
    throw new Error(
      'THEYPAID_BASE_URL must not contain a query string, a fragment, or credentials',
    );
  }
}

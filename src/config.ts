export interface MerchantConfig {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
}

const DEFAULT_BASE_URL = 'https://merchant.theypaid.io';
const DEFAULT_TIMEOUT_MS = 10_000;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): MerchantConfig {
  const apiKey = env.THEYPAID_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('THEYPAID_API_KEY is required');
  }

  const baseUrl = (env.THEYPAID_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(
    /\/$/,
    '',
  );

  const timeoutRaw = env.THEYPAID_TIMEOUT_MS?.trim();
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  if (timeoutRaw) {
    const parsed = Number(timeoutRaw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error('THEYPAID_TIMEOUT_MS must be a positive number');
    }
    timeoutMs = parsed;
  }

  return { apiKey, baseUrl, timeoutMs };
}

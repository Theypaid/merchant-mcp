export type UsdtInput = number | string;

const SCALE = 1_000_000n;
const MAX_MICRO_USDT = 9_000_000_000n * SCALE;
const MAX_NUMBER_INPUT = 1_000_000;
const DECIMAL = /^(0|[1-9]\d*)(?:\.(\d{1,6}))?$/;

function parseDecimal(value: string): bigint | null {
  if (value.length > 32) return null;
  const match = DECIMAL.exec(value);
  if (!match) return null;
  return BigInt(match[1]) * SCALE + BigInt((match[2] ?? '').padEnd(6, '0'));
}

/**
 * The merchant API accepts JSON numbers. Check that the exact micro-USDT
 * amount survives conversion to the number that will be sent over the wire.
 * For large amounts, a decimal string preserves the user's intended digits
 * until this check; a JavaScript number has already lost that information.
 */
export function parseUsdt(value: UsdtInput): { micro: bigint; apiNumber: number } | null {
  let micro: bigint | null;
  if (typeof value === 'string') {
    micro = parseDecimal(value);
  } else {
    if (!Number.isFinite(value) || value < 0 || value >= MAX_NUMBER_INPUT) return null;
    const rounded = Math.round(value * Number(SCALE));
    const normalized = rounded / Number(SCALE);
    const noise = Number.EPSILON * Math.max(1, Math.abs(value)) * 2;
    if (Math.abs(value - normalized) > noise) return null;
    micro = BigInt(rounded);
  }

  if (micro === null || micro > MAX_MICRO_USDT) return null;
  const apiNumber = Number(micro) / Number(SCALE);
  if (parseDecimal(apiNumber.toString()) !== micro) return null;
  return { micro, apiNumber };
}

export const USDT_INPUT_DESCRIPTION =
  'USDT amount with at most 6 decimal places, up to 9,000,000,000. ' +
  'Use a decimal string for amounts of 1,000,000 or more. ' +
  'Amounts that cannot be represented unchanged as an API JSON number are rejected.';

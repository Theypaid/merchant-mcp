import {
  MerchantApiError,
  MerchantCancelledError,
  MerchantResponseError,
  MerchantTimeoutError,
} from './errors.js';

export type ToolResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

export function toolSuccess(result: unknown, apiKey = ''): ToolResult {
  return {
    content: [{ type: 'text', text: redact(JSON.stringify(result, null, 2), apiKey) }],
  };
}

export function toolFailure(payload: unknown, apiKey = ''): ToolResult {
  return {
    content: [{ type: 'text', text: redact(JSON.stringify(payload), apiKey) }],
    isError: true,
  };
}

export function errorPayload(error: unknown, apiKey: string): unknown {
  if (error instanceof MerchantApiError) {
    const body = error.body;
    if (body && typeof body === 'object') {
      const record = body as Record<string, unknown>;
      const payload: Record<string, unknown> = {
        statusCode: record.statusCode ?? error.statusCode,
        reason: record.reason ?? 'HTTP_ERROR',
        description: redact(String(record.description ?? error.message), apiKey),
      };
      if (record.details !== undefined) {
        payload.details = redactDeep(record.details, apiKey);
      }
      return payload;
    }
    return {
      statusCode: error.statusCode,
      reason: 'HTTP_ERROR',
      description: redact(
        typeof body === 'string' && body ? body : error.message,
        apiKey,
      ),
    };
  }
  if (error instanceof MerchantResponseError) {
    return {
      statusCode: error.statusCode,
      reason: 'INVALID_RESPONSE',
      description: redact(error.message, apiKey),
    };
  }
  if (error instanceof MerchantTimeoutError) {
    return {
      reason: 'TIMEOUT',
      description: redact(error.message, apiKey),
    };
  }
  if (error instanceof MerchantCancelledError) {
    return {
      reason: 'CANCELLED',
      description: redact(error.message, apiKey),
    };
  }
  const message = error instanceof Error ? error.message : 'Request failed';
  return {
    reason: 'REQUEST_FAILED',
    description: redact(message, apiKey),
  };
}

// The key can sit anywhere in a nested error body, so redact the JSON text,
// matching the key the way JSON.stringify writes it.
function redactDeep(value: unknown, apiKey: string): unknown {
  if (!apiKey) {
    return value;
  }
  const text = JSON.stringify(value);
  if (text === undefined) {
    return value;
  }
  const needle = JSON.stringify(apiKey).slice(1, -1);
  return JSON.parse(text.split(needle).join('[redacted]')) as unknown;
}

function redact(message: string, apiKey: string): string {
  if (!apiKey) {
    return message;
  }
  const escaped = JSON.stringify(apiKey).slice(1, -1);
  let out = message.split(apiKey).join('[redacted]');
  if (escaped !== apiKey) {
    out = out.split(escaped).join('[redacted]');
  }
  return out;
}

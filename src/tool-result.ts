import { MerchantApiError, MerchantTimeoutError } from './errors.js';

export type ToolResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

export function toolSuccess(result: unknown): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
  };
}

export function toolFailure(payload: unknown): ToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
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
        payload.details = record.details;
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
  if (error instanceof MerchantTimeoutError) {
    return {
      reason: 'TIMEOUT',
      description: redact(error.message, apiKey),
    };
  }
  const message = error instanceof Error ? error.message : 'Request failed';
  return {
    reason: 'REQUEST_FAILED',
    description: redact(message, apiKey),
  };
}

function redact(message: string, apiKey: string): string {
  if (!apiKey) {
    return message;
  }
  return message.split(apiKey).join('[redacted]');
}

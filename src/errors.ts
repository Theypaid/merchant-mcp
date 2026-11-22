export class MerchantApiError extends Error {
  readonly statusCode: number;
  readonly body: unknown;

  constructor(message: string, statusCode: number, body: unknown) {
    super(message);
    this.name = 'MerchantApiError';
    this.statusCode = statusCode;
    this.body = body;
  }
}

export class MerchantTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MerchantTimeoutError';
  }
}

/** A 2xx response whose body is not JSON, such as an HTML page from a proxy. */
export class MerchantResponseError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'MerchantResponseError';
    this.statusCode = statusCode;
  }
}

/** The MCP client cancelled the tool call before the request finished. */
export class MerchantCancelledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MerchantCancelledError';
  }
}

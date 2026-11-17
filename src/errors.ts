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

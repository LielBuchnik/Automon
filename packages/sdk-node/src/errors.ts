export type AutoMonErrorOptions = {
  status?: number;
  code?: string;
  body?: unknown;
  cause?: unknown;
};

/** Base error for all AutoMon SDK failures. */
export class AutoMonError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly body?: unknown;

  constructor(message: string, options: AutoMonErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "AutoMonError";
    this.status = options.status;
    this.code = options.code;
    this.body = options.body;
  }
}

/** Raised for HTTP 401 responses (invalid or missing API key). */
export class AutoMonAuthError extends AutoMonError {
  constructor(message: string, options: AutoMonErrorOptions = {}) {
    super(message, options);
    this.name = "AutoMonAuthError";
  }
}

/** Raised for HTTP 400 / 422 validation failures. */
export class AutoMonValidationError extends AutoMonError {
  constructor(message: string, options: AutoMonErrorOptions = {}) {
    super(message, options);
    this.name = "AutoMonValidationError";
  }
}

/** Raised for network failures, timeouts, or exhausted retries. */
export class AutoMonNetworkError extends AutoMonError {
  constructor(message: string, options: AutoMonErrorOptions = {}) {
    super(message, options);
    this.name = "AutoMonNetworkError";
  }
}

export class DomainError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500;

  constructor(status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500, message: string) {
    super(message);
    this.name = "DomainError";
    this.status = status;
  }
}

export function notFound(message = "Resource not found"): DomainError {
  return new DomainError(404, message);
}

export function forbidden(message = "Forbidden"): DomainError {
  return new DomainError(403, message);
}

export function conflict(message: string): DomainError {
  return new DomainError(409, message);
}

export function badRequest(message: string): DomainError {
  return new DomainError(400, message);
}

export function unauthorized(message = "Invalid API key"): DomainError {
  return new DomainError(401, message);
}

export function unprocessable(message: string): DomainError {
  return new DomainError(422, message);
}

export function payloadTooLarge(message = "Payload too large"): DomainError {
  return new DomainError(413, message);
}

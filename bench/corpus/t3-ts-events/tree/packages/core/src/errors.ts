/** A refusal the caller can act on. The API layer maps each class to a status code. */
export class DomainError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = new.target.name;
  }
}

export class NotFoundError extends DomainError {
  constructor(what: string, id: string) {
    super("not_found", `${what} ${id} not found`);
  }
}

/** The request is well formed, but the record's state does not allow it. */
export class ConflictError extends DomainError {
  constructor(message: string) {
    super("conflict", message);
  }
}

export class ValidationError extends DomainError {
  constructor(message: string) {
    super("invalid", message);
  }
}

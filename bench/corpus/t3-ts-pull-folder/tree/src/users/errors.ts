export type UserErrorCode = "invalid-login" | "invalid-email" | "invalid-role" | "login-taken" | "not-found";

export class UserError extends Error {
  readonly code: UserErrorCode;

  constructor(code: UserErrorCode, message: string) {
    super(message);
    this.name = "UserError";
    this.code = code;
  }
}

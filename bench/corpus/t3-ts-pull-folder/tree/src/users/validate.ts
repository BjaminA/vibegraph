// Checks on what a caller gives for a user. Each returns the normalised value
// or throws a UserError.

import { UserError } from "./errors.ts";
import { ROLES, type Role } from "./user.ts";

const LOGIN = /^[a-z0-9](?:[a-z0-9-]{1,30})[a-z0-9]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 3 to 32 characters: lower-case letters, digits and hyphens, no hyphen at either end. */
export function validateLogin(login: unknown): string {
  if (typeof login !== "string") throw new UserError("invalid-login", "a login is a string");
  const value = login.trim().toLowerCase();
  if (!LOGIN.test(value)) {
    throw new UserError("invalid-login", `login ${JSON.stringify(login)} must be 3 to 32 lower-case letters, digits or hyphens`);
  }
  return value;
}

export function validateEmail(email: unknown): string {
  if (typeof email !== "string" || !EMAIL.test(email.trim())) {
    throw new UserError("invalid-email", `not an email address: ${JSON.stringify(email)}`);
  }
  return email.trim();
}

export function validateRole(role: unknown): Role {
  if (!ROLES.includes(role as Role)) throw new UserError("invalid-role", `role must be one of ${ROLES.join(", ")}`);
  return role as Role;
}

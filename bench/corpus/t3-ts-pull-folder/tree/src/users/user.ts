// The user model and its mapping from a `users` row.

import type { Row } from "../db/database.ts";

export type Role = "member" | "admin" | "owner";

export const ROLES: readonly Role[] = ["member", "admin", "owner"];

export interface User {
  id: number;
  login: string;
  email: string;
  role: Role;
  createdAt: string;
  disabledAt: string | null;
}

/** What a caller gives to create a user. */
export interface NewUser {
  login: string;
  email: string;
}

// The login is kept in the `name` column: the users table predates the field's
// name in the model.
export function fromRow(row: Row): User {
  return {
    id: row.id as number,
    login: row.name as string,
    email: row.email as string,
    role: row.role as Role,
    createdAt: row.created_at as string,
    disabledAt: (row.disabled_at as string | null) ?? null,
  };
}

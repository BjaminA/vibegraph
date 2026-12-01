// The only module that reads or writes the `users` table.

import { systemClock, type Clock } from "../clock.ts";
import type { Database } from "../db/database.ts";
import { UserError } from "./errors.ts";
import { fromRow, type NewUser, type Role, type User } from "./user.ts";
import { validateEmail, validateLogin, validateRole } from "./validate.ts";

const TABLE = "users";

/** Creates a user. A new user is always a member; only changeRole raises it. */
export function createUser(db: Database, input: NewUser, clock: Clock = systemClock): User {
  const login = validateLogin(input.login);
  const email = validateEmail(input.email);
  if (db.findOne(TABLE, { name: login })) throw new UserError("login-taken", `login ${login} is taken`);
  const row = db.insert(TABLE, {
    name: login,
    email,
    role: "member",
    created_at: clock.now().toISOString(),
  });
  return fromRow(row);
}

export function getUser(db: Database, id: number): User | null {
  const row = db.findOne(TABLE, { id });
  return row ? fromRow(row) : null;
}

export function findUserByLogin(db: Database, login: string): User | null {
  const row = db.findOne(TABLE, { name: login.trim().toLowerCase() });
  return row ? fromRow(row) : null;
}

export function listUsers(db: Database): User[] {
  return db
    .select(TABLE)
    .map(fromRow)
    .sort((a, b) => a.id - b.id);
}

export function changeRole(db: Database, id: number, role: Role): User {
  const value = validateRole(role);
  if (db.update(TABLE, { id }, { role: value }) === 0) throw new UserError("not-found", `no user ${id}`);
  return getUser(db, id)!;
}

export function disableUser(db: Database, id: number, clock: Clock = systemClock): User {
  if (db.update(TABLE, { id }, { disabled_at: clock.now().toISOString() }) === 0) {
    throw new UserError("not-found", `no user ${id}`);
  }
  return getUser(db, id)!;
}

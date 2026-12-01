import assert from "node:assert/strict";
import { test } from "node:test";
import { fixedClock } from "../clock.ts";
import { openDatabase } from "../db/database.ts";
import { migrate } from "../db/migrate.ts";
import { createUser, disableUser } from "../users/repository.ts";
import { endSession, startSession, verifySession } from "./sessions.ts";

const start = fixedClock("2026-03-01T09:00:00.000Z");

async function withUser() {
  const db = openDatabase();
  await migrate(db, { clock: start });
  const user = createUser(db, { login: "ada", email: "ada@example.com" }, start);
  return { db, user };
}

test("a session verifies with its own token until it expires", async () => {
  const { db, user } = await withUser();
  const session = startSession(db, user.id, 14, start);
  assert.equal(session.expiresAt, "2026-03-15T09:00:00.000Z");
  assert.equal(verifySession(db, session.id, session.token, start), user.id);
  assert.equal(verifySession(db, session.id, `${session.token}x`, start), null);
  assert.equal(verifySession(db, session.id, session.token, fixedClock("2026-03-15T09:00:00.000Z")), null);
});

test("an ended session no longer verifies", async () => {
  const { db, user } = await withUser();
  const session = startSession(db, user.id, 1, start);
  assert.equal(endSession(db, session.id), true);
  assert.equal(verifySession(db, session.id, session.token, start), null);
  assert.equal(endSession(db, session.id), false);
});

test("a disabled or unknown user cannot start a session", async () => {
  const { db, user } = await withUser();
  disableUser(db, user.id, start);
  assert.throws(() => startSession(db, user.id, 1, start), /disabled/);
  assert.throws(() => startSession(db, 99, 1, start), /no user/);
});

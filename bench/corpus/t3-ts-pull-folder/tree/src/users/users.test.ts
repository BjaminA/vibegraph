import assert from "node:assert/strict";
import { test } from "node:test";
import { fixedClock } from "../clock.ts";
import { openDatabase } from "../db/database.ts";
import { migrate } from "../db/migrate.ts";
import { UserError } from "./errors.ts";
import { changeRole, createUser, disableUser, findUserByLogin, getUser, listUsers } from "./repository.ts";

const clock = fixedClock("2026-03-01T09:00:00.000Z");

async function fresh() {
  const db = openDatabase();
  await migrate(db, { clock });
  return db;
}

const code = (c: string) => (e: unknown) => e instanceof UserError && e.code === c;

test("a created user reads back by id and by login", async () => {
  const db = await fresh();
  const user = createUser(db, { login: "ada", email: "ada@example.com" }, clock);
  assert.equal(user.login, "ada");
  assert.equal(user.email, "ada@example.com");
  assert.equal(user.createdAt, "2026-03-01T09:00:00.000Z");
  assert.equal(getUser(db, user.id)?.login, "ada");
  assert.equal(findUserByLogin(db, "ADA")?.id, user.id);
});

test("a login is stored lower-case and taken only once", async () => {
  const db = await fresh();
  assert.equal(createUser(db, { login: " Grace ", email: "grace@example.com" }).login, "grace");
  assert.throws(() => createUser(db, { login: "grace", email: "other@example.com" }), code("login-taken"));
});

test("a login and an email address are validated", async () => {
  const db = await fresh();
  assert.throws(() => createUser(db, { login: "a", email: "a@example.com" }), code("invalid-login"));
  assert.throws(() => createUser(db, { login: "alan", email: "alan" }), code("invalid-email"));
  assert.equal(listUsers(db).length, 0);
});

test("a new user is a member until changeRole raises it", async () => {
  const db = await fresh();
  const user = createUser(db, { login: "linus", email: "linus@example.com" });
  assert.equal(user.role, "member");
  assert.equal(changeRole(db, user.id, "admin").role, "admin");
  assert.throws(() => changeRole(db, user.id, "root" as never), code("invalid-role"));
  assert.throws(() => changeRole(db, 999, "admin"), code("not-found"));
});

test("disableUser stamps the time from the clock", async () => {
  const db = await fresh();
  const user = createUser(db, { login: "barbara", email: "barbara@example.com" });
  assert.equal(user.disabledAt, null);
  const later = fixedClock("2026-03-02T10:30:00.000Z");
  assert.equal(disableUser(db, user.id, later).disabledAt, "2026-03-02T10:30:00.000Z");
});

test("users are listed in the order they were created", async () => {
  const db = await fresh();
  for (const login of ["carol", "alice", "bob"]) createUser(db, { login, email: `${login}@example.com` });
  assert.deepEqual(listUsers(db).map((u) => u.login), ["carol", "alice", "bob"]);
  assert.equal(getUser(db, 42), null);
});

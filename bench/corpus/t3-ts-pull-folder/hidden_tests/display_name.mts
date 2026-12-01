// Hidden test for t3-ts-pull-folder: run by the oracle, never shown to the
// agent. `TASK_TREE` is the staged tree. Exit 0 when every case passes, 1 when
// one fails, 2 when the tree's modules cannot be loaded at all.
//
// What is required of the tree, and only this:
// - src/db/database.ts exports openDatabase() and src/db/migrate.ts exports
//   migrate(db), which applies every file in src/migrations/ (both as the
//   parent has them; the task does not ask to change them);
// - src/users/repository.ts or src/users/index.ts exports a function that
//   creates a user from (db, input), named createUser, addUser or insertUser,
//   and one that reads a user from (db, id), named getUser, getUserById,
//   findUserById, findUser or readUser; either may return a promise;
// - the user it returns carries the display name as `displayName` or
//   `display_name` (the input is given both spellings, so either is read), and
//   the login as `login` or `name`.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const tree = process.env.TASK_TREE as string;
const load = async (rel: string) =>
  existsSync(`${tree}/${rel}`) ? import(pathToFileURL(`${tree}/${rel}`).href) : {};

const CREATE = ["createUser", "addUser", "insertUser"];
const READ = ["getUser", "getUserById", "findUserById", "findUser", "readUser"];

let openDatabase: any, migrate: any, create: any, read: any;
try {
  ({ openDatabase } = await load("src/db/database.ts"));
  ({ migrate } = await load("src/db/migrate.ts"));
  const modules = [await load("src/users/repository.ts"), await load("src/users/index.ts")];
  const pick = (names: string[]) =>
    modules.flatMap((m) => names.map((n) => m[n])).find((f) => typeof f === "function");
  create = pick(CREATE);
  read = pick(READ);
} catch (e) {
  console.log(`FAIL the tree's modules do not load: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(2);
}
for (const [name, value] of [["openDatabase", openDatabase], ["migrate", migrate], ["a create function", create], ["a read function", read]]) {
  if (typeof value !== "function") {
    console.log(`FAIL the tree has no ${name}`);
    process.exit(2);
  }
}

const displayOf = (user: any) => user?.displayName ?? user?.display_name;
const loginOf = (user: any) => user?.login ?? user?.name;

async function fresh() {
  const db = openDatabase();
  await migrate(db);
  return db;
}

const cases: [string, () => Promise<void>][] = [
  [
    "every migration applies to a fresh database",
    async () => {
      await fresh();
    },
  ],
  [
    "a user created with a display name reads it back",
    async () => {
      const db = await fresh();
      const made = await create(db, {
        login: "ada",
        email: "ada@example.com",
        displayName: "Ada Lovelace",
        display_name: "Ada Lovelace",
      });
      assert.equal(displayOf(made), "Ada Lovelace", "the created user");
      const back = await read(db, made.id);
      assert.equal(displayOf(back), "Ada Lovelace", "the user read back");
      assert.equal(loginOf(back), "ada", "the login read back");
    },
  ],
  [
    "a user created without a display name reads its login as one",
    async () => {
      const db = await fresh();
      const made = await create(db, { login: "grace", email: "grace@example.com" });
      const back = await read(db, made.id);
      assert.equal(displayOf(back), "grace");
      assert.equal(loginOf(back), "grace");
    },
  ],
  [
    "two users keep their own display names",
    async () => {
      const db = await fresh();
      const a = await create(db, { login: "alan", email: "alan@example.com", displayName: "Alan T", display_name: "Alan T" });
      const b = await create(db, { login: "joan", email: "joan@example.com" });
      assert.equal(displayOf(await read(db, a.id)), "Alan T");
      assert.equal(displayOf(await read(db, b.id)), "joan");
    },
  ],
];

let failed = 0;
for (const [name, run] of cases) {
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
console.log(`${cases.length - failed} of ${cases.length} passed`);
process.exit(failed ? 1 : 0);

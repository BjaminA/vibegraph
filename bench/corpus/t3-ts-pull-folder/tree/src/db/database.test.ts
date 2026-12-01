import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "./database.ts";
import { DatabaseError } from "./errors.ts";
import { listMigrations, migrate } from "./migrate.ts";

const code = (c: string) => (e: unknown) => e instanceof DatabaseError && e.code === c;

function people() {
  const db = openDatabase();
  db.createTable("people", [
    { name: "id", type: "integer", primaryKey: true },
    { name: "handle", type: "text", nullable: false, unique: true },
    { name: "age", type: "integer" },
  ]);
  return db;
}

test("an insert assigns the next id and fills the defaults", () => {
  const db = people();
  assert.deepEqual(db.insert("people", { handle: "a" }), { id: 1, handle: "a", age: null });
  assert.equal(db.insert("people", { handle: "b", age: 3 }).id, 2);
});

test("a row is copied in and out", () => {
  const db = people();
  const row = db.insert("people", { handle: "a" });
  row.handle = "changed";
  assert.equal(db.findOne("people", { id: 1 })?.handle, "a");
});

test("unknown columns, nulls, types and duplicates are refused", () => {
  const db = people();
  db.insert("people", { handle: "a" });
  assert.throws(() => db.insert("people", { handle: "b", colour: "red" }), code("no-column"));
  assert.throws(() => db.insert("people", {}), code("not-null"));
  assert.throws(() => db.insert("people", { handle: "c", age: "old" }), code("wrong-type"));
  assert.throws(() => db.insert("people", { handle: "a" }), code("unique"));
  assert.throws(() => db.select("nobody"), code("no-table"));
});

test("an added column takes its default on existing rows", () => {
  const db = people();
  db.insert("people", { handle: "a" });
  db.addColumn("people", { name: "active", type: "boolean", nullable: false, default: true });
  assert.equal(db.findOne("people", { handle: "a" })?.active, true);
  assert.throws(() => db.addColumn("people", { name: "score", type: "integer", nullable: false }), code("not-null"));
});

test("update and delete report how many rows they touched", () => {
  const db = people();
  db.insert("people", { handle: "a", age: 1 });
  db.insert("people", { handle: "b", age: 1 });
  assert.equal(db.update("people", { age: 1 }, { age: 2 }), 2);
  assert.throws(() => db.update("people", { handle: "b" }, { handle: "a" }), code("unique"));
  assert.equal(db.delete("people", { handle: "a" }), 1);
  assert.deepEqual(db.select("people").map((r) => r.handle), ["b"]);
});

test("the migrations are numbered uniquely and apply once", async () => {
  const files = await listMigrations();
  assert.ok(files.length > 0);
  assert.deepEqual(files.map((f) => f.number), [...files.map((f) => f.number)].sort((a, b) => a - b));
  const db = openDatabase();
  assert.equal((await migrate(db)).length, files.length);
  assert.deepEqual(await migrate(db), []);
  assert.ok(db.hasTable("users") && db.hasTable("sessions"));
});

// The migration runner. It lists the migrations folder, loads each file it has
// not applied yet, in number order, and applies the file's `up` operations.
// Each applied migration is recorded in `_migrations` before the next starts.

import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { systemClock, type Clock } from "../clock.ts";
import { applyOperation } from "./apply.ts";
import type { Database } from "./database.ts";
import { DatabaseError } from "./errors.ts";
import type { Operation } from "./operations.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The folder the service's migrations live in. */
export const MIGRATIONS_DIR = path.join(HERE, "..", "migrations");

const FILE_NAME = /^(\d{4})_([a-z0-9_]+)\.ts$/;
const LEDGER = "_migrations";

export interface MigrationFile {
  number: number;
  name: string;
  file: string;
}

export interface MigrateOptions {
  dir?: string;
  clock?: Clock;
}

/** Every migration file in `dir`, in number order. */
export async function listMigrations(dir: string = MIGRATIONS_DIR): Promise<MigrationFile[]> {
  const found: MigrationFile[] = [];
  for (const file of await readdir(dir)) {
    const m = FILE_NAME.exec(file);
    if (m) found.push({ number: Number(m[1]), name: m[2], file });
  }
  found.sort((a, b) => a.number - b.number);
  for (let i = 1; i < found.length; i++) {
    if (found[i].number === found[i - 1].number) {
      throw new DatabaseError("bad-migration", `two migrations numbered ${found[i].number}: ${found[i - 1].file}, ${found[i].file}`);
    }
  }
  return found;
}

/** A migration's operations. The module is loaded by its path at run time. */
export async function loadMigration(dir: string, migration: MigrationFile): Promise<Operation[]> {
  const mod = await import(pathToFileURL(path.join(dir, migration.file)).href);
  if (!Array.isArray(mod.up)) throw new DatabaseError("bad-migration", `${migration.file} exports no \`up\` list`);
  return mod.up as Operation[];
}

function ensureLedger(db: Database): void {
  if (db.hasTable(LEDGER)) return;
  db.createTable(LEDGER, [
    { name: "number", type: "integer", primaryKey: true },
    { name: "name", type: "text", nullable: false },
    { name: "applied_at", type: "timestamp", nullable: false },
  ]);
}

/** Applies every migration `db` has not had yet; returns the files applied. */
export async function migrate(db: Database, options: MigrateOptions = {}): Promise<string[]> {
  const dir = options.dir ?? MIGRATIONS_DIR;
  const clock = options.clock ?? systemClock;
  ensureLedger(db);
  const done = new Set(db.select(LEDGER).map((row) => row.number));
  const applied: string[] = [];
  for (const migration of await listMigrations(dir)) {
    if (done.has(migration.number)) continue;
    for (const operation of await loadMigration(dir, migration)) applyOperation(db, operation);
    db.insert(LEDGER, { number: migration.number, name: migration.name, applied_at: clock.now().toISOString() });
    applied.push(migration.file);
  }
  return applied;
}

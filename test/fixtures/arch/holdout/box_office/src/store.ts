import Database from "better-sqlite3";
import { settings } from "./settings";

const db = new Database(settings.databaseFile);
db.pragma("journal_mode = WAL");

export function all<T>(sql: string, ...values: unknown[]): T[] {
  return db.prepare(sql).all(...values) as T[];
}

export function one<T>(sql: string, ...values: unknown[]): T | undefined {
  return db.prepare(sql).get(...values) as T | undefined;
}

/** Runs a statement and returns how many rows it changed. */
export function change(sql: string, ...values: unknown[]): number {
  return db.prepare(sql).run(...values).changes;
}

export function together<T>(work: () => T): T {
  return db.transaction(work)();
}

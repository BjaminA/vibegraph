// The in-memory database: named tables of typed columns and rows. The schema
// is built by migrations (src/db/migrate.ts); the repositories read and write
// rows. Rows are copied on the way in and on the way out, so no caller holds a
// reference to a stored row.

import { DatabaseError } from "./errors.ts";
import type { ColumnSpec, ColumnType, Value } from "./operations.ts";

export type Row = Record<string, Value>;

interface Column {
  name: string;
  type: ColumnType;
  nullable: boolean;
  default: Value;
  primaryKey: boolean;
  unique: boolean;
}

interface Table {
  columns: Map<string, Column>;
  rows: Row[];
  nextId: number;
}

function toColumn(spec: ColumnSpec): Column {
  const primaryKey = spec.primaryKey ?? false;
  return {
    name: spec.name,
    type: spec.type,
    nullable: spec.nullable ?? !primaryKey,
    default: spec.default ?? null,
    primaryKey,
    unique: spec.unique ?? primaryKey,
  };
}

function hasType(type: ColumnType, value: Value): boolean {
  if (value === null) return true;
  switch (type) {
    case "integer":
      return Number.isInteger(value);
    case "boolean":
      return typeof value === "boolean";
    case "text":
    case "timestamp":
      return typeof value === "string";
  }
}

const matches = (row: Row, where: Row) => Object.entries(where).every(([k, v]) => row[k] === v);

export class Database {
  #tables = new Map<string, Table>();

  hasTable(name: string): boolean {
    return this.#tables.has(name);
  }

  tableNames(): string[] {
    return [...this.#tables.keys()].sort();
  }

  columnsOf(name: string): string[] {
    return [...this.#table(name).columns.keys()];
  }

  // ── schema ────────────────────────────────────────────────────────────

  createTable(name: string, columns: ColumnSpec[]): void {
    if (this.#tables.has(name)) throw new DatabaseError("table-exists", `table ${name} already exists`);
    const table: Table = { columns: new Map(), rows: [], nextId: 1 };
    for (const spec of columns) table.columns.set(spec.name, toColumn(spec));
    this.#tables.set(name, table);
  }

  addColumn(name: string, spec: ColumnSpec): void {
    const table = this.#table(name);
    if (table.columns.has(spec.name)) throw new DatabaseError("column-exists", `${name}.${spec.name} already exists`);
    const column = toColumn(spec);
    if (!column.nullable && column.default === null && table.rows.length > 0) {
      throw new DatabaseError("not-null", `${name}.${spec.name} needs a default: the table has rows`);
    }
    table.columns.set(column.name, column);
    for (const row of table.rows) row[column.name] = column.default;
  }

  createIndex(name: string, column: string, unique: boolean): void {
    const col = this.#column(name, column);
    if (!unique) return; // a lookup index changes nothing in memory
    const seen = new Set<Value>();
    for (const row of this.#table(name).rows) {
      const value = row[column];
      if (value !== null && seen.has(value)) throw new DatabaseError("unique", `${name}.${column} has duplicates`);
      seen.add(value);
    }
    col.unique = true;
  }

  backfill(name: string, column: string, from: string): void {
    this.#column(name, column);
    this.#column(name, from);
    for (const row of this.#table(name).rows) if (row[column] === null) row[column] = row[from];
  }

  renameColumn(name: string, from: string, to: string): void {
    const table = this.#table(name);
    const column = this.#column(name, from);
    if (table.columns.has(to)) throw new DatabaseError("column-exists", `${name}.${to} already exists`);
    table.columns.delete(from);
    table.columns.set(to, { ...column, name: to });
    for (const row of table.rows) {
      row[to] = row[from];
      delete row[from];
    }
  }

  dropColumn(name: string, column: string): void {
    const table = this.#table(name);
    this.#column(name, column);
    table.columns.delete(column);
    for (const row of table.rows) delete row[column];
  }

  renameTable(name: string, to: string): void {
    const table = this.#table(name);
    if (this.#tables.has(to)) throw new DatabaseError("table-exists", `table ${to} already exists`);
    this.#tables.delete(name);
    this.#tables.set(to, table);
  }

  dropTable(name: string): void {
    this.#table(name);
    this.#tables.delete(name);
  }

  // ── rows ──────────────────────────────────────────────────────────────

  insert(name: string, values: Row): Row {
    const table = this.#table(name);
    this.#known(name, table, values);
    const row: Row = {};
    for (const column of table.columns.values()) {
      let value = values[column.name] === undefined ? column.default : values[column.name];
      if (column.primaryKey && column.type === "integer" && value === null) value = table.nextId;
      this.#check(name, table, column, value, null);
      row[column.name] = value;
    }
    for (const column of table.columns.values()) {
      const value = row[column.name];
      if (column.primaryKey && typeof value === "number") table.nextId = Math.max(table.nextId, value + 1);
    }
    table.rows.push(row);
    return { ...row };
  }

  select(name: string, where: Row = {}): Row[] {
    const table = this.#table(name);
    this.#known(name, table, where);
    return table.rows.filter((row) => matches(row, where)).map((row) => ({ ...row }));
  }

  findOne(name: string, where: Row): Row | null {
    return this.select(name, where)[0] ?? null;
  }

  /** Applies `changes` to every row matching `where`; returns how many changed. */
  update(name: string, where: Row, changes: Row): number {
    const table = this.#table(name);
    this.#known(name, table, where);
    this.#known(name, table, changes);
    const hit = table.rows.filter((row) => matches(row, where));
    for (const row of hit) {
      for (const [key, value] of Object.entries(changes)) this.#check(name, table, table.columns.get(key)!, value, row);
    }
    for (const row of hit) Object.assign(row, changes);
    return hit.length;
  }

  delete(name: string, where: Row): number {
    const table = this.#table(name);
    this.#known(name, table, where);
    const before = table.rows.length;
    table.rows = table.rows.filter((row) => !matches(row, where));
    return before - table.rows.length;
  }

  // ── checks ────────────────────────────────────────────────────────────

  #table(name: string): Table {
    const table = this.#tables.get(name);
    if (!table) throw new DatabaseError("no-table", `no table ${name}`);
    return table;
  }

  #column(name: string, column: string): Column {
    const col = this.#table(name).columns.get(column);
    if (!col) throw new DatabaseError("no-column", `${name} has no column ${column}`);
    return col;
  }

  #known(name: string, table: Table, values: Row): void {
    for (const key of Object.keys(values)) {
      if (!table.columns.has(key)) throw new DatabaseError("no-column", `${name} has no column ${key}`);
    }
  }

  #check(name: string, table: Table, column: Column, value: Value, self: Row | null): void {
    if (value === null && !column.nullable) throw new DatabaseError("not-null", `${name}.${column.name} cannot be null`);
    if (!hasType(column.type, value)) throw new DatabaseError("wrong-type", `${name}.${column.name} takes ${column.type}`);
    if (column.unique && value !== null && table.rows.some((row) => row !== self && row[column.name] === value)) {
      throw new DatabaseError("unique", `${name}.${column.name} already holds ${String(value)}`);
    }
  }
}

export function openDatabase(): Database {
  return new Database();
}

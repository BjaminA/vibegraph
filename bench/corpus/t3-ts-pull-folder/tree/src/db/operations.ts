// The schema operations a migration may list. A migration file exports `up`,
// an array of these, and the runner applies them in order (src/db/migrate.ts,
// src/db/apply.ts).

export type ColumnType = "integer" | "text" | "boolean" | "timestamp";

export type Value = string | number | boolean | null;

export interface ColumnSpec {
  name: string;
  type: ColumnType;
  /** Defaults to true, except for a primary key. */
  nullable?: boolean;
  /** The value a row gets when an insert leaves the column out. */
  default?: Value;
  primaryKey?: boolean;
  unique?: boolean;
}

export type Operation =
  | { op: "createTable"; table: string; columns: ColumnSpec[] }
  | {
      op: "addColumn";
      table: string;
      column: string;
      type: ColumnType;
      nullable?: boolean;
      default?: Value;
      unique?: boolean;
    }
  | { op: "createIndex"; table: string; column: string; unique?: boolean }
  /** Copies `from` into `column` on every row where `column` is null. */
  | { op: "backfill"; table: string; column: string; from: string }
  | { op: "renameColumn"; table: string; from: string; to: string }
  | { op: "dropColumn"; table: string; column: string }
  | { op: "renameTable"; table: string; to: string }
  | { op: "dropTable"; table: string };

// Every failure the database raises is a DatabaseError with a code, so a caller
// can tell a missing table from a broken constraint without reading messages.

export type DatabaseErrorCode =
  | "no-table"
  | "table-exists"
  | "no-column"
  | "column-exists"
  | "not-null"
  | "wrong-type"
  | "unique"
  | "bad-migration";

export class DatabaseError extends Error {
  readonly code: DatabaseErrorCode;

  constructor(code: DatabaseErrorCode, message: string) {
    super(message);
    this.name = "DatabaseError";
    this.code = code;
  }
}

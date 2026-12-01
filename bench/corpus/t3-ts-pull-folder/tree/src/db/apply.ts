// One schema operation applied to a database.

import type { Database } from "./database.ts";
import { DatabaseError } from "./errors.ts";
import type { Operation } from "./operations.ts";

export function applyOperation(db: Database, operation: Operation): void {
  switch (operation.op) {
    case "createTable":
      return db.createTable(operation.table, operation.columns);
    case "addColumn":
      return db.addColumn(operation.table, {
        name: operation.column,
        type: operation.type,
        nullable: operation.nullable,
        default: operation.default,
        unique: operation.unique,
      });
    case "createIndex":
      return db.createIndex(operation.table, operation.column, operation.unique ?? false);
    case "backfill":
      return db.backfill(operation.table, operation.column, operation.from);
    case "renameColumn":
      return db.renameColumn(operation.table, operation.from, operation.to);
    case "dropColumn":
      return db.dropColumn(operation.table, operation.column);
    case "renameTable":
      return db.renameTable(operation.table, operation.to);
    case "dropTable":
      return db.dropTable(operation.table);
    default:
      throw new DatabaseError("bad-migration", `unknown operation ${JSON.stringify(operation)}`);
  }
}

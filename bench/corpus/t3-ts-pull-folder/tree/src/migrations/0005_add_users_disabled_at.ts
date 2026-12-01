import type { Operation } from "../db/operations.ts";

export const up: Operation[] = [
  { op: "addColumn", table: "users", column: "disabled_at", type: "timestamp", nullable: true },
];

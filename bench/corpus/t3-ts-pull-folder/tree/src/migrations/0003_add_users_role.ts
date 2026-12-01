import type { Operation } from "../db/operations.ts";

export const up: Operation[] = [
  { op: "addColumn", table: "users", column: "role", type: "text", nullable: false, default: "member" },
];

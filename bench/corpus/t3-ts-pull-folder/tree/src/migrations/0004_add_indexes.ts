import type { Operation } from "../db/operations.ts";

export const up: Operation[] = [
  { op: "createIndex", table: "sessions", column: "user_id" },
  { op: "createIndex", table: "users", column: "email", unique: true },
];

import type { Operation } from "../db/operations.ts";

export const up: Operation[] = [
  {
    op: "createTable",
    table: "sessions",
    columns: [
      { name: "id", type: "integer", primaryKey: true },
      { name: "user_id", type: "integer", nullable: false },
      { name: "token", type: "text", nullable: false },
      { name: "created_at", type: "timestamp", nullable: false },
      { name: "expires_at", type: "timestamp", nullable: false },
    ],
  },
];

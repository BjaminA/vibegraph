import type { Operation } from "../db/operations.ts";

export const up: Operation[] = [
  {
    op: "createTable",
    table: "users",
    columns: [
      { name: "id", type: "integer", primaryKey: true },
      { name: "name", type: "text", nullable: false, unique: true },
      { name: "email", type: "text", nullable: false },
      { name: "created_at", type: "timestamp", nullable: false },
    ],
  },
];

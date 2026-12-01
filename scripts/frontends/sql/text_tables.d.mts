// Types for text_tables.mjs, read by the TypeScript side (src/server/sql_zones.ts).
export const STATEMENT_START: RegExp;
export function normTable(t: string): string;
export function tablesOf(sqlText: string): { writes: string[]; reads: string[]; verb: string } | null;

// WHEN A STRING IS SQL (2026-11-01, M-SQL). Two steps. The PRE-GATE is a
// cheap test every host frontend makes before it keeps a string's whole text
// as `sql.text`: it starts with a statement verb, and it names a structural
// keyword or is handed to a call whose name runs SQL. parse_cst.py carries a
// copy of these patterns; test/fixtures/sql/vectors.json pins both copies.
// The decision is the reader's (read_sql.mjs `accepted`): the text must parse
// as a statement, so "Update failed" and "Select a file" stay prose.

export const SQL_START = /^\s*\(?\s*(select|with|insert|update|delete|merge|replace|upsert|create|alter|drop|truncate|copy)\b/i;
export const SQL_STRUCT = /\b(from|into|set|table|values|index|view|function|trigger|join|where|returning)\b/i;

/** A call's last name segment that runs the SQL it is handed (the one list;
 *  sql_zones.ts reads it for the calls it follows). */
export const SQL_RUNNER = /(^|\.)(query|queryRaw|\$queryRaw|\$queryRawUnsafe|execute|executemany|executescript|executeQuery|execute_batch|\$executeRaw|\$executeRawUnsafe|exec|prepare|run|all|get|any|one|many|none|oneOrNone|manyOrNone|raw|unsafe|sql|text|SQL|fetch|fetchrow|fetchval|fetch_one|fetch_all|fetch_optional|fetch_many|query_row|query_one|query_map|query_as|query_scalar|sqlite3_exec|sqlite3_prepare_v2|PQexec|PQexecParams)$/;

/** Table names that are English, not tables: a sentence that happens to parse
 *  ("Select a file from the list") is prose. */
export const PROSE_TABLES = new Set(["the", "a", "an", "this", "that", "these", "those", "your", "my", "our", "their", "his", "her", "its", "one", "each", "every", "some", "any", "here", "there", "it"]);

export function looksLikeSql(text, { runner = false } = {}) {
  return typeof text === "string" && SQL_START.test(text) && (runner || SQL_STRUCT.test(text));
}

export const isSqlRunner = (callee) => typeof callee === "string" && SQL_RUNNER.test(callee);

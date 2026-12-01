#!/usr/bin/env node
// THE STAMP (2026-11-01, M-SQL.4): the SQL a host frontend kept (`sql.text`,
// host_text.mjs; parse_cst.py's copy for Python) is read here, where the IR
// is made, so every path that yields an IR yields the facts. Each node's
// text goes through the one reader: accepted, it gains `sql.statements`;
// not SQL after all ("Update failed: retry"), `sql` is removed.
//
// Effects, from what the code is seen to run:
//   * a call already stamped db gains `effectOp` from its statements' verbs;
//   * a call with NO effect stamped gains `effectKind: "db"` only when its
//     name runs SQL (gate.mjs) or it is a database's command line AND it is
//     handed SQL the reader accepted. Both, never one: a runner's name alone
//     is not enough (`map.get`), nor is SQL text alone (a log line).
// A bound or returned literal is not run where it is written: facts, no effect.
//
// Imported by the four Node frontends; `--batch` (JSON {files} on stdin,
// {files} out) serves parse_cst.py.

import { loadSqlParser, readSql } from "./read_sql.mjs";
import { isSqlRunner } from "./gate.mjs";
import { SQL_CLI } from "./host_text.mjs";

const opOf = (statements) => {
  const ops = statements.map((s) => s.op).filter(Boolean);
  return ops.includes("write") ? "write" : ops.includes("delete") ? "delete" : ops.includes("read") ? "read" : null;
};

/** Read every kept SQL text of one IR, in place. */
export async function stampSql(ir) {
  const kept = (ir?.nodes ?? []).filter((n) => n?.sql && typeof n.sql.text === "string" && !n.sql.statements);
  if (!kept.length) return ir;
  const parser = await loadSqlParser();
  for (const n of kept) {
    const r = readSql(parser, n.sql.text, { holes: n.sql.holes ?? [] });
    if (!r.accepted) { delete n.sql; continue; }
    n.sql.statements = r.statements;
    const callee = n.funcName ?? n.callTarget ?? "";
    const op = opOf(r.statements);
    if (!callee || !op) continue;
    // a chain's call that holds the SQL (`db.prepare("…").all()`) names a runner too
    if (!n.effectKind && (isSqlRunner(callee) || isSqlRunner(n.sql.on ?? "") || SQL_CLI.test(callee))) {
      n.effectKind = "db";
      if (n.type === "call") n.isEffect = true;
    }
    if (n.effectKind === "db" && !n.effectOp) n.effectOp = op;
  }
  return ir;
}

const IS_MAIN = !!process.argv[1] && /(^|[\\/])stamp\.mjs$/.test(process.argv[1]);
if (IS_MAIN && process.argv[2] === "--batch") {
  let raw = "";
  process.stdin.setEncoding("utf-8");
  for await (const chunk of process.stdin) raw += chunk;
  const { files } = JSON.parse(raw || "{}");
  for (const ir of Object.values(files ?? {})) await stampSql(ir);
  process.stdout.write(JSON.stringify({ files: files ?? {} }));
}

#!/usr/bin/env node
// M-SQL.3 — the SQL linker: a function a statement calls, or a trigger runs,
// that another .sql file of the project defines. JSON {files} in on stdin,
// {files} out, like every linker; it sees only the .sql files.
//
// SQL resolves a function by name in the database, so files are not scopes:
// every definition in the project counts. Which one runs follows the same
// rule as within a file (builder.mjs): one argument list across every
// definition links to the LAST one (a later migration's CREATE OR REPLACE
// replaces an earlier one; files are taken in path order, which is how a
// migrations folder is applied); two argument lists are overloads, and the
// call stays unlinked (the C++ rule). A call already linked within its file
// keeps that link.

export function linkFiles(files) {
  const defs = new Map(); // name → [{ file, id, args }]
  for (const file of Object.keys(files).sort()) {
    for (const n of files[file]?.nodes ?? []) {
      if (n.type !== "function_def" || !n.name) continue;
      if (!defs.has(n.name)) defs.set(n.name, []);
      defs.get(n.name).push({ file, id: n.id, args: (n.params ?? []).join(", ") });
    }
  }
  for (const [file, ir] of Object.entries(files)) {
    const edges = (ir.edges ??= []);
    const linked = new Set(edges.filter((e) => e.type === "reference").map((e) => e.source));
    for (const n of ir.nodes ?? []) {
      if (linked.has(n.id) || n.type !== "call") continue;
      // a nested call names its function; a trigger's statement names the one it runs
      const name = n.nested ? n.funcName : n.sql?.statements?.[0]?.ddl?.kind === "trigger" ? n.sql.statements[0].ddl.function : null;
      const found = name ? defs.get(name) : null;
      if (!found?.length || new Set(found.map((d) => d.args)).size !== 1) continue;
      const to = found[found.length - 1];
      if (to.file === file) continue; // the builder links within a file
      edges.push({ source: n.id, target: to.id, type: "reference", targetFile: to.file, qualifiedTarget: `${files[to.file].modulePath ?? to.file}:${name}` });
    }
  }
  return files;
}

// Main guard by this file's NAME: the pipeline imports linkFiles in-process,
// and inside the packaged bundle import.meta.url IS argv[1].
if (process.argv[1] && /link_sql\.mjs$/.test(process.argv[1])) {
  let raw = "";
  process.stdin.setEncoding("utf-8");
  for await (const chunk of process.stdin) raw += chunk;
  const { files } = JSON.parse(raw);
  process.stdout.write(JSON.stringify({ files: linkFiles(files ?? {}) }));
}

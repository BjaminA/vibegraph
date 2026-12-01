// Shell inside another file (2026-10-30: a GitHub workflow, a composite
// action, a Dockerfile, a Procfile, a systemd unit), read as the shell it runs
// with everything else blanked (../embedded_shell.mjs): one IR for the file,
// its lines and columns the file's own. Called by builder.mjs's parseFile,
// which hands in its buildFromSource (no import back, no cycle).
//
//   - each masked `${{ … }}` reads back as the file writes it in a node's
//     label, args and preview; its id keeps the masked name, which the
//     rewriter mints the same way from the same masked text
//   - each script runs in a shell of its own (a step, a RUN, a process), so a
//     call links only to a function its own script defines
//   - `embedded` says which scripts were read, which were not and why

import { embeddedExpressions, embeddedScripts, embeddedSource, isMaskedName } from "../embedded_shell.mjs";

export async function parseEmbedded(source, moduleId, buildFromSource, host) {
  const ws = embeddedScripts(host, source);
  const { builder, ir, dropped } = await buildFromSource(embeddedSource(host, source, ws.scripts), moduleId);
  delete ir.shebang;
  if (ir.envReads) { ir.envReads = ir.envReads.filter((r) => !isMaskedName(r.name)); if (!ir.envReads.length) delete ir.envReads; }
  // longest first (a short stand-in is a substring of a longer one); a function
  // replacement, so the `$` in the original is never read as a pattern
  const exprs = embeddedExpressions(host, source, ws.scripts).sort((a, b) => b.masked.length - a.masked.length);
  const unmask = (s, n) => {
    if (typeof s !== "string" || !s.includes("$_")) return s;
    for (const x of exprs) if (x.line >= n.line && x.line <= (n.endLine ?? n.line) && s.includes(x.masked)) s = s.replace(x.masked, () => x.original);
    return s;
  };
  for (const n of ir.nodes) {
    for (const k of ["funcName", "callTarget", "preview", "label", "text"]) if (typeof n[k] === "string") n[k] = unmask(n[k], n);
    if (Array.isArray(n.args)) n.args = n.args.map((a) => unmask(a, n));
  }
  const scriptOf = (line) => ws.scripts.findIndex((s) => line >= s.line && line <= s.endLine);
  const byId = new Map(ir.nodes.map((n) => [n.id, n]));
  const local = new Set(builder.callSites.map((c) => c.id));
  ir.edges = ir.edges.filter((e) => !(e.type === "reference" && local.has(e.source) && byId.get(e.target)?.type === "function_def"));
  for (const { id, funcName } of builder.callSites) {
    const at = scriptOf(byId.get(id)?.line);
    const def = ir.nodes.find((n) => n.type === "function_def" && n.name === funcName && scriptOf(n.line) === at);
    if (def) ir.edges.push({ source: id, target: def.id, type: "reference" });
  }
  ir.embedded = {
    host,
    ...(ws.on?.length ? { on: ws.on } : {}),
    scripts: ws.scripts.map(({ start, end, ...s }) => s),
    ...(ws.skipped.length ? { skipped: ws.skipped } : {}),
    ...(ws.uses?.length ? { uses: ws.uses } : {}),
    ...(ws.error ? { error: ws.error } : {}),
  };
  return { ir, dropped };
}

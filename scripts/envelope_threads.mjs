// WHICH THREADS A CHANGE CAN REACH (2026-12-29). A thread
// is reused only when nothing scripts/extract_thread.py read for it moved. Most
// of what it reads is the files it walks (`filesReached`, taken from the full
// walk even for a slim test thread). It reads five things from OTHER files, and
// until now any change to one of the first two re-extracted every thread, so a
// new source file cost the whole extraction:
//
//   module paths       `project_modules`: asked only whether the module a
//                      visited file imports a name from is the project's
//   Class.method       resolve_project_method: asked only for the
//                      `module:Class.method` a visited file's viaLocal edge names,
//                      and answered by the FIRST such file in map order
//   SQL functions      sql_function_names: read only while walking a .sql file
//                      (never compared before: a changed one could go unseen)
//   a callback's       registrar_fn / callback_runs: the function a visited
//   registrar          file hands a callback to, and up to three it is passed
//                      on to, which need not be on the thread (same)
//   whether a linked   `target_file in project_ir`
//   file exists
//
// And two files with one module path share a thread node's id, so the second is
// walked without being named in `filesReached`: a change to either counts for
// both. test:envelope-cache compares each kind of change with a full build.
const METHOD_ID = /^module\/[^/]+\.class\/[^/]+\.fn$/;
const PASSED_ON = 4; // extract_thread.py callback_runs: depth 0 to 3

/** What the extractor can read from this file while walking another. */
export function fileFacts(ir) {
  const nodes = ir?.nodes ?? [];
  const methods = nodes.filter((n) => METHOD_ID.test(n.id)).map((n) => n.id);
  const sql = ir?.language === "sql" ? nodes.filter((n) => n.type === "function_def").map((n) => n.name) : [];
  return { m: ir?.modulePath ?? "", ...(methods.length ? { q: methods.sort() } : {}), ...(sql.length ? { s: sql.sort() } : {}) };
}

const methodKeys = (f) => (f?.q ?? []).map((id) => { const [, c, m] = id.split("/"); return `${f.m}:${c.slice(0, -".class".length)}.${m.slice(0, -".fn".length)}`; });
/** The members of one set and not the other. */
const moved = (a, b) => new Set([...a].filter((x) => !b.has(x)).concat([...b].filter((x) => !a.has(x))));
const valuesOf = (facts, get) => new Set(Object.values(facts).flatMap(get));

/**
 * @param was {{ files: Record<string,string>, facts: Record<string,object> }} the linked files (by hash) and their
 *   facts when the threads were extracted
 * @param now the same, plus `irs`: the linked files themselves
 * @returns {(thread: object) => boolean} would extracting this thread again give the same thread?
 */
export function reusableThreads(was, now) {
  const names = Object.keys(now.files);
  const changed = new Set([...names, ...Object.keys(was.files)].filter((f) => was.files[f] !== now.files[f]));
  if (!changed.size) return () => true;
  // "the first such file" is a question about order: files kept in another one, nothing is reused
  const kept = names.filter((f) => f in was.files);
  if (Object.keys(was.files).filter((f) => f in now.files).some((f, i) => f !== kept[i])) return () => false;

  const modules = moved(valuesOf(was.facts, (f) => (f.m ? [f.m] : [])), valuesOf(now.facts, (f) => (f.m ? [f.m] : [])));
  const sql = moved(valuesOf(was.facts, (f) => f.s ?? []), valuesOf(now.facts, (f) => f.s ?? [])).size > 0;
  const methods = new Set();
  for (const f of changed) for (const k of moved(new Set(methodKeys(was.facts[f])), new Set(methodKeys(now.facts[f])))) methods.add(k);
  const shared = new Set([...changed].flatMap((f) => [was.facts[f]?.m, now.facts[f]?.m]).filter(Boolean));

  const index = new Map();
  const byId = (file) => {
    if (!index.has(file)) {
      const m = new Map();
      for (const n of now.irs[file]?.nodes ?? []) if (!m.has(n.id)) m.set(n.id, n);
      index.set(file, m);
    }
    return index.get(file);
  };
  /** Does the function this call reaches, or one it passes the callback on to, sit in a changed file? */
  const registrarMoved = (file, call, depth = 0) => {
    if (depth >= PASSED_ON || !call) return false;
    for (const e of now.irs[file]?.edges ?? []) {
      if (e.source !== call || e.type !== "reference") continue;
      const target = e.targetFile ?? file;
      if (changed.has(target)) return true;
      for (const p of byId(target).get(e.target)?.paramRuns ?? []) if (registrarMoved(target, p.passes?.call, depth + 1)) return true;
    }
    return false;
  };
  const answers = new Map();
  /** Did anything a walk of this unchanged file asks of other files move? */
  const asksWhatMoved = (file) => {
    if (answers.has(file)) return answers.get(file);
    const ir = now.irs[file];
    const yes = shared.has(now.facts[file]?.m)
      || (sql && ir.language === "sql")
      || (ir.nodes ?? []).some((n) => (n.type === "import_from" && modules.has(n.module))
        || (n.inCallback ?? []).some((c) => c.runs === "unknown" && registrarMoved(file, c.call)))
      || (ir.edges ?? []).some((e) => e.type === "reference" && ((e.viaLocal && methods.has(e.qualifiedTarget)) || (e.targetFile && changed.has(e.targetFile) && !(e.targetFile in was.files && e.targetFile in now.files))));
    answers.set(file, yes);
    return yes;
  };
  return (t) => ![t.seed?.file, ...(t.filesReached ?? [])].some((f) => changed.has(f) || !(f in now.files) || asksWhatMoved(f));
}

// THE FILE A THREAD NODE'S CALL IS WRITTEN IN (2026-10-12 in thread_contract.ts;
// moved here 2026-11-01, M-SQL.5, so the thread view decides it the same
// way). A terminal has no file of its own (nothing to open), but the call is
// written in the step it hangs off. Looking its IR node id up project-wide
// returns the FIRST file holding that id, and ids repeat across files
// (`module/EXAMPLES.assign` in two), so a terminal read another file's
// imports, or the tooltip showed another file's SQL. The thread's own edges
// decide: a terminal folds every call with its label, and the one its
// irNodeId names hangs off the edge whose irSource is that id. Webview-safe.

export interface OwnerThreadLike {
  nodes: ReadonlyArray<{ id: string; file?: string | null; irNodeId?: string | null }>;
  edges?: ReadonlyArray<{ from: string; to: string; kind?: string; irSource?: string | null }>;
}

/** A lookup from a thread node's id to the file its call is written in;
 *  `fileOfNode` is the last resort when no edge says (a project-wide lookup). */
export function threadOwnerFiles(thread: OwnerThreadLike, fileOfNode?: (irNodeId: string) => string | null): (id: string) => string | null {
  const parentOf = new Map<string, string>();
  for (const e of thread.edges ?? []) if (e.kind !== "flow" && !parentOf.has(e.to)) parentOf.set(e.to, e.from);
  const byNodeId = new Map(thread.nodes.map((x) => [x.id, x]));
  const siteOf = new Map<string, string>();
  for (const e of thread.edges ?? []) {
    const to = byNodeId.get(e.to);
    if (to?.irNodeId && e.irSource === to.irNodeId && !siteOf.has(e.to)) siteOf.set(e.to, e.from);
  }
  return (id: string) => {
    const n = byNodeId.get(id);
    if (!n) return null;
    if (n.file) return n.file;
    for (let p = siteOf.get(n.id) ?? parentOf.get(n.id), hops = 0; p && hops < 8; p = parentOf.get(p), hops++) {
      const f = byNodeId.get(p)?.file;
      if (f) return f;
    }
    return n.irNodeId ? fileOfNode?.(n.irNodeId) ?? null : null;
  };
}

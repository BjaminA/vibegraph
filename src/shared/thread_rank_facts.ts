// The facts one thread's terminals are ranked from (2026-09-29, moved out of
// the React hook so the server, the MCP brief and the CLI rank a thread
// exactly as the thread view and the code view do): the owning file's IR
// node and the stack index, through `factsFrom` — one path, so no two
// surfaces ever rank a call apart.

import { factsFrom, type NodeFacts, type RankNode } from "./thread_rank.ts";

interface FactsThread {
  nodes: ReadonlyArray<{ irNodeId?: string | null }>;
  entryPointId?: string | null;
}
interface FactsFile { nodes?: ReadonlyArray<{ id?: string; effectKind?: unknown }> }
interface FactsStack {
  importsByFile?: Record<string, any[]>;
  localsByFile?: Record<string, any[]>;
  [k: string]: unknown;
}
interface FactsCrossings {
  byThread?: Record<string, ReadonlyArray<{ nodeId?: string | null }>>;
  all?: ReadonlyArray<{ nodeId?: string | null }>;
}

/** Which files hold a node id, in the project's own order. */
export type FactsIndex = Map<string, Array<{ file: string; node: { effectKind?: unknown } }>>;

/** The whole project's index, for a caller that ranks many threads of one
 *  envelope: without it each thread reads every node of every file. */
export function factsIndex(files: Record<string, FactsFile>, wanted?: ReadonlySet<string>): FactsIndex {
  const out: FactsIndex = new Map();
  for (const [file, data] of Object.entries(files)) {
    for (const n of data?.nodes ?? []) {
      if (!n.id || (wanted && !wanted.has(n.id))) continue;
      const at = out.get(n.id);
      if (!at) out.set(n.id, [{ file, node: n }]);
      else if (at[at.length - 1].file !== file) at.push({ file, node: n }); // the first node of an id in a file
    }
  }
  return out;
}

export function threadFacts(
  thread: FactsThread,
  projectIR: Record<string, FactsFile> | null,
  stack: FactsStack | null,
  crossings: FactsCrossings | null,
  index?: FactsIndex,
): (n: RankNode) => NodeFacts {
  const byId = index ?? factsIndex(projectIR ?? {}, new Set(thread.nodes.map((n) => n.irNodeId).filter(Boolean) as string[]));
  const list = crossings?.byThread?.[thread.entryPointId ?? ""] ?? crossings?.all ?? [];
  const crossingIds = new Set(list.map((c) => c.nodeId));
  return factsFrom({
    ownerFile: (n) => n.file ?? (n.irNodeId ? byId.get(n.irNodeId)?.at(-1)?.file ?? null : null),
    irNode: (file, id) => byId.get(id)?.find((x) => x.file === file)?.node ?? null,
    imports: (f) => stack?.importsByFile?.[f] ?? [],
    locals: (f) => stack?.localsByFile?.[f] ?? [],
    stack: (stack ?? null) as never,
    crossing: (n) => !!n.irNodeId && crossingIds.has(n.irNodeId),
  });
}

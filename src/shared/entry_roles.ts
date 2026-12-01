// What each entry point is, for routing and counts (2026-10-30, a field
// review: prompt routing chose among 1,987 threads of which 56 start a
// program, and every count read as if all were alike).
//
//   program          a place a program starts (a route, a CLI, a model, a
//                    script, a person's seed)
//   test             a test: it feeds "Tested by", and is routed to only when
//                    the prompt is about tests
//   library          a public function other files call, that nothing which
//                    starts a program walks
//   library-reached  one that a program already walks: its thread repeats part
//                    of a program's, and the counts say so
//
// Every entry keeps its id (rules and skills are scoped by it). Routing leaves
// tests out; a library function stays routable, because a prompt about it is
// better answered by its own thread than by a program that passes through it.

export type EntryRole = "program" | "test" | "library" | "library-reached";

interface EntryLike { id: string; kind?: string }
interface ThreadLike { entryPointId?: string | null; seed?: { file?: string; irNodeId?: string }; nodes?: ReadonlyArray<{ kind?: string; file?: string | null; irNodeId?: string | null }> }

export function entryRoles(entryPoints: ReadonlyArray<EntryLike>, threads: ReadonlyArray<ThreadLike>): Map<string, EntryRole> {
  const kind = new Map(entryPoints.map((e) => [e.id, e.kind ?? ""]));
  const walked = new Set<string>();
  for (const t of threads) {
    const k = kind.get(t.entryPointId ?? "");
    if (k === "test" || k === "public_api") continue;
    for (const n of t.nodes ?? []) if (n.kind === "step" && n.file && n.irNodeId) walked.add(`${n.file}|${n.irNodeId}`);
  }
  const roles = new Map<string, EntryRole>();
  for (const e of entryPoints) roles.set(e.id, e.kind === "test" ? "test" : e.kind === "public_api" ? "library" : "program");
  for (const t of threads) {
    if (roles.get(t.entryPointId ?? "") === "library" && walked.has(`${t.seed?.file}|${t.seed?.irNodeId}`)) roles.set(t.entryPointId!, "library-reached");
  }
  return roles;
}

/** Is the prompt about tests (then test threads may be routed to)? */
export const aboutTests = (prompt: string): boolean => /\b(tests?|testing|spec|fixtures?)\b|\btest_\w+|\w+_test\b|\.test\.|\.spec\./i.test(prompt);

/** The entry points by role, said in one line. */
export function entryCountLine(roles: Map<string, EntryRole>): string {
  const n = { program: 0, test: 0, library: 0, "library-reached": 0 };
  for (const r of roles.values()) n[r]++;
  const lib = n.library + n["library-reached"];
  return `${roles.size} entry points: ${n.program} start a program, ${n.test} are tests (they feed "Tested by"), ${lib} are library functions${n["library-reached"] ? ` (${n["library-reached"]} of them a program already walks)` : ""}`;
}

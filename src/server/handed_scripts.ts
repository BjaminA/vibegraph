// A SCRIPT A CALL HANDS ON, NOT ONE IT STARTS (2026-11-05, test:arch-hubs).
//
//   execFile("bash", [orchestrator, "reports/weekly.sh"])
//
// starts the orchestrator; the literal is its argument, and the orchestrator
// decides whether it runs. Read as a start, the literal made weekly.sh a
// process box of its own, cut out of the scripts it sits beside. The hop stays
// (the route does name it); only "this call started it" goes.
//
// Said when the same thread names another script and that script itself names
// this one. Limit: a thread that really starts both is read the same way.

interface Hop { kind?: string; fileOp?: string; file: string; entryPointId: string; targets: ReadonlyArray<{ route: string }> }

export function handedOn<H extends Hop>(hops: readonly H[]): Set<H> {
  const commands = hops.filter((h) => h.kind === "command" && !h.fileOp);
  const names = new Map<string, Set<string>>();
  for (const h of commands) for (const t of h.targets) (names.get(h.file) ?? names.set(h.file, new Set()).get(h.file)!).add(t.route);
  const out = new Set<H>();
  for (const h of commands) {
    if (h.targets.length !== 1) continue;
    const script = h.targets[0].route;
    const carrier = commands.some((o) => o !== h && o.entryPointId === h.entryPointId
      && o.targets.some((t) => t.route !== script && t.route !== h.file && names.get(t.route)?.has(script)));
    if (carrier) out.add(h);
  }
  return out;
}

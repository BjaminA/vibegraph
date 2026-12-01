// A project update as a DELTA (2026-10-26, from field use: a run's own edits
// set off a full pass, and 61 s of its 91 s went on sending the whole project
// model, every file's IR and every thread, to the page again). After a pass,
// the server sends the files and threads that changed, the files gone and the
// threads' order; the page rebuilds the whole envelope from the one it holds,
// so everything downstream sees the shape it always did. Pure and shared: the
// server builds the delta (envelope_send.ts), the page applies it.

export interface EnvelopeDelta {
  delta: true;
  /** relative path -> the file's IR, for each file new or re-parsed */
  filesChanged: Record<string, unknown>;
  filesRemoved: string[];
  /** every thread's entry point, in order; a thread not in `threadsChanged` is the one held */
  threadOrder: string[];
  threadsChanged: Array<{ entryPointId: string }>;
}

export interface Held { files: Record<string, unknown>; threads: Array<{ entryPointId?: string }> }

/** The whole files and threads from what is held and a delta, or null when the held set cannot answer it. */
export function applyEnvelopeDelta(held: Held | null, d: EnvelopeDelta): { files: Record<string, unknown>; threads: unknown[] } | null {
  if (!held) return null;
  const files: Record<string, unknown> = { ...held.files };
  for (const f of d.filesRemoved) delete files[f];
  Object.assign(files, d.filesChanged);
  const had = new Map(held.threads.filter((t) => t.entryPointId).map((t) => [t.entryPointId!, t]));
  const fresh = new Map(d.threadsChanged.map((t) => [t.entryPointId, t]));
  const threads: unknown[] = [];
  for (const id of d.threadOrder) {
    const t = fresh.get(id) ?? had.get(id);
    if (!t) return null; // a thread neither held nor sent: ask for the whole
    threads.push(t);
  }
  return { files, threads };
}

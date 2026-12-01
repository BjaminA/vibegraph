// WHICH THREAD AN ID NAMES (2026-11-04, a field review: the prompt hook
// printed `web/app/page.tsx:Page` for a session whose shell sat one folder
// above the project; `brief` run there read that folder, where the thread is
// `proj/web/app/page.tsx:Page`, and refused the id, and its "Did you mean"
// listed eight threads that shared the function's name, not the one that
// shared its path).
//
// An entry id is `<file>:<name>`, the file relative to the root it was read
// from, so one thread spelled from two folders differs only by leading
// folders. An id that names exactly one thread that way is that thread, said
// so; more than one is listed, never chosen. Pure.

export interface EntryLookup {
  /** the thread's id, or null */
  id: string | null;
  /** set when the id was read as another spelling */
  note?: string;
  /** when no thread: the nearest ids, the same path from another folder first */
  near: string[];
}

const cut = (id: string) => { const i = id.lastIndexOf(":"); return i < 0 ? { file: id, name: "" } : { file: id.slice(0, i), name: id.slice(i + 1) }; };
const base = (file: string) => file.split("/").pop() ?? file;
/** One path spelled from two folders: equal, or one ends with the other at a folder boundary. */
const samePath = (a: string, b: string) => a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);

export function lookupEntry(ids: readonly string[], given: string, max = 8): EntryLookup {
  if (ids.includes(given)) return { id: given, near: [] };
  const spelled = ids.filter((id) => samePath(id, given));
  if (spelled.length === 1) {
    return { id: spelled[0], note: `${given} read as ${spelled[0]}: the one thread that id names, spelled from another folder`, near: [] };
  }
  const g = cut(given);
  const rank = (id: string): number => {
    if (spelled.includes(id)) return 0;
    const c = cut(id);
    if (samePath(c.file, g.file)) return 1; // the same file, another function
    if (g.name && c.name === g.name && base(c.file) === base(g.file)) return 2;
    if (g.name && c.name === g.name) return 3;
    if (g.name && id.includes(g.name)) return 4;
    return -1;
  };
  const near = ids.map((id) => ({ id, r: rank(id) })).filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.id.localeCompare(b.id)).slice(0, max).map((x) => x.id);
  return { id: null, near };
}

// h034: why a plan is empty, judged apart from the matcher it judges. First cause that applies:
// missed (a reached file, function or class is named), unreached (one VibeGraph read and no thread reaches),
// unread (a tracked file it did not read), none named.
const SPAN = /`([^`\n]+)`/g;
const PATH = /[A-Za-z0-9_\-.()[\]@+]+(?:\/[A-Za-z0-9_\-.()[\]@+]+)+|[A-Za-z0-9_\-]+(?:\.[A-Za-z0-9_\-]+)+/g;
const WORD = /[A-Za-z_$][A-Za-z0-9_$]*(?:\.[A-Za-z_$][A-Za-z0-9_$]*)*/g;
const shaped = (w) => /[_.]/.test(w.replace(/^_+|_+$/g, "")) || /[a-z0-9][A-Z]/.test(w);

export function namesIn(text) {
  const out = new Set();
  const add = (s) => { const t = s.trim().replace(/\(.*\)$/, "").replace(/^[("'./]+|[)"',.:;/]+$/g, ""); if (t.length > 1 && !/\s/.test(t)) out.add(t); };
  for (const m of text.matchAll(SPAN)) add(m[1]);
  for (const m of text.matchAll(PATH)) add(m[0]);
  for (const m of text.matchAll(WORD)) if (shaped(m[0])) add(m[0]);
  return [...out];
}

const isFile = (name, files) => files.some((f) => f === name || f.endsWith(`/${name}`)
  || (name.includes("/") && (f.replace(/\.[^./]+$/, "") === name || f.replace(/\.[^./]+$/, "").endsWith(`/${name}`))));

export function causeOf(text, d) {
  const read = Object.keys(d.defs), reachedFiles = new Set(d.threads.flatMap((t) => [t.seed.file, ...t.filesReached]));
  const reachedNames = new Set(d.threads.flatMap((t) => [t.seed.qualifiedName.split(/[.:]/).pop(),
    ...t.nodes.filter((n) => n.kind === "seed" || n.kind === "step")
      .flatMap((n) => [n.label, String(n.label ?? "").split(/[.:]/).pop(), String(n.id ?? "").replace(/:/g, ".")])]));
  const defined = new Set(Object.values(d.defs).flat());
  // a dotted name counts only whole: `res.ok` is not a function `ok` of the project
  const names = namesIn(text), is = {
    missed: (n) => isFile(n, [...reachedFiles]) || reachedNames.has(n) && (defined.has(n) || n.includes(".")),
    unreached: (n) => isFile(n, read) || defined.has(n),
    unread: (n) => isFile(n, d.tracked),
  };
  for (const cause of ["missed", "unreached", "unread"]) {
    const hit = names.filter(is[cause]);
    if (hit.length) return { cause, names: hit };
  }
  return { cause: "none named", names: [] };
}

// A MODULE LOAD IS NOT A RUN (2026-12-10, a field review: a page's
// `import("./panel.js").then((m) => m.mount(el))` drew the page as the caller
// of a command, and the module as a program of its own).
//
// `import()`, `require`, `importScripts`, a worklet's `addModule` and Python's
// `spec_from_file_location` bring a file's code into the process that asks.
// Nothing is started. Two readers each knew the bare spelling by the NAME of
// the call they were handed, so any wrapping hid it:
//
//   import("./x.js").then(cb)            (await import("./x.js")).mount()
//   Promise.all([import("./a.js"), …])   lazy(() => import("./x.js"))
//   app.use("/x", require("./x.js"))     require("./x.js")(app)
//
// What decides is the call NEAREST the path, whatever is around it. Read here
// once, for the crossing index (what the map says), the discoverer (what is a
// program of its own) and src/server/file_ops.ts.
//
// Pure: one IR node and the literal in, an answer out.

/** The last word of a callee: `fs.promises.readFile` → readFile. */
export const lastWord = (callee) => String(callee).replace(/^(?:await|new)\s+/, "").split(/[./:]/).pop() ?? "";

/** Builds a path and nothing else: the call that matters is the one around it
 *  (`spawn("node", [require.resolve("./x.js")])` is a spawn). */
const PATHING = /^(?:join|resolve|normalize|abspath|realpath|URL|Path|PurePath|fileURLToPath|str|String|fspath)$/;

const LOADERS = /^(?:import|require|importScripts|addModule|importActual|requireActual|spec_from_file_location|SourceFileLoader|load_source)$/;

/** The calls around `literal` inside a node's own text, the nearest first;
 *  the node's callee when its text does not hold the literal. */
export function callsAround(node, literal) {
  const callee = node?.funcName || node?.callTarget || "";
  const args = (Array.isArray(node?.args) ? node.args : []).filter((a) => typeof a === "string");
  const texts = [...(callee ? [`${callee}(${args.join(", ")})`] : []), ...(typeof node?.preview === "string" ? [node.preview] : [])];
  const text = texts.find((t) => t.includes(literal));
  if (!text) return callee ? [callee] : [];
  const out = [];
  let depth = 0;
  for (let i = text.indexOf(literal) - 1; i >= 0; i--) {
    if (text[i] === ")") depth++;
    else if (text[i] === "(") {
      if (depth) { depth--; continue; }
      const name = /([A-Za-z_$][\w$.]*)\s*$/.exec(text.slice(0, i))?.[1];
      if (name) out.push(name);
    }
  }
  return out;
}

/** The call that decides what happens to the file a literal names. */
export function decidingCall(node, literal) {
  return callsAround(node, literal).find((c) => !PATHING.test(lastWord(c))) ?? null;
}

/** True when the literal is what a module load loads. */
export function loadsModule(node, literal) {
  const near = decidingCall(node, literal);
  return !!near && LOADERS.test(lastWord(near));
}

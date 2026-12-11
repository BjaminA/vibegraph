// WHAT A CALL ON A LOADED MODULE REACHES (2026-12-10). The linker followed
// `const { mount } = await import("./panel.js")` and no other spelling, so the
// same load written with `.then` ended the thread and the module read as a
// program nothing in the project calls. A loaded module's function runs in
// the loader's process, like an imported one; these spellings say which:
//
//   import("./x").then((m) => m.mount())       import("./x").then(({ mount }) => mount())
//   const m = await import("./x"); m.mount()   (await import("./x")).mount()
//   const [a, b] = await Promise.all([import("./a"), import("./b")]); a.run()
//   require("./x").mount()
//
// Refused, never guessed: a path the code builds, a name bound twice in one
// scope, a name an inner function or callback takes as its own parameter, and
// a destructuring the parser cut short.
//
// NAMED LIMITS: what a framework does with a load it is handed
// (`lazy(() => import("./View"))`, `app.use(require("./routes"))`) is not
// followed; a static namespace (`import * as ns`, `const ns = require(…)`) is
// the linker's own limit.

const SPEC = String.raw`(["'\`])([^"'\`$]+)\1`;
const IMPORT = new RegExp(String.raw`^\s*import\(\s*${SPEC}\s*\)\s*$`);
const THEN = new RegExp(String.raw`^\s*(?:await\s+)?import\(\s*${SPEC}\s*\)\s*\.\s*then$`);
const DIRECT = new RegExp(String.raw`^(?:\(\s*await\s+import\(\s*${SPEC}\s*\)\s*\)|require\(\s*${SPEC.replace("\\1", "\\3")}\s*\))\s*\.\s*([A-Za-z_$][\w$]*)$`);
const NAME = /^[A-Za-z_$][\w$]*$/;
const calleeOf = (n) => n.funcName ?? n.callTarget ?? "";

/** `{ a, b: c = 1 }` → Map(local → exported), or null when it is not whole. */
export function destructured(pattern) {
  const m = /^\s*\{([^{}]*)\}\s*$/.exec(pattern ?? "");
  if (!m) return null;
  const out = new Map();
  for (const part of m[1].split(",")) {
    const p = part.trim().replace(/\s*=.*$/, "");
    if (!p || p.startsWith("...")) continue;
    const [exported, local] = p.includes(":") ? p.split(":").map((x) => x.trim()) : [p, p];
    if (NAME.test(local)) out.set(local, exported);
  }
  return out;
}

function scopeOf(id) {
  const segs = id.split("/");
  for (let k = segs.length - 2; k >= 0; k--) if (segs[k].endsWith(".fn")) return segs.slice(0, k + 1).join("/");
  return "module";
}
const paramNames = (params) => new Set((params ?? []).flatMap((p) => [...(destructured(p)?.keys() ?? [/^\s*(?:\.\.\.)?([A-Za-z_$][\w$]*)/.exec(p)?.[1]])].filter(Boolean)));

/** `resolve(spec, node)` → the project file a specifier names, or null.
 *  Returns `(node) → { file, name } | null`: the export a call reaches. */
export function loadedCalls(nodes, resolve) {
  const byScope = new Map(); // scope → Map(name → file | null), null = bound twice
  const assigned = new Map(); // scope → Map(name → times)
  const callbacks = new Map(); // call id → { file, params }
  const fnParams = new Map();
  const bind = (scope, name, file) => (byScope.get(scope) ?? byScope.set(scope, new Map()).get(scope)).set(name, file);
  for (const n of nodes) {
    if (n.type === "function_def") { fnParams.set(n.id, paramNames(n.params)); continue; }
    const callee = calleeOf(n);
    if (n.callbackParams?.length) {
      const m = THEN.exec(callee);
      const first = n.callbackParams.find((c) => c.arg === 0)?.params?.[0];
      callbacks.set(n.id, { file: m && first ? resolve(m[2], n) : null, first, all: n.callbackParams });
    }
    if (n.type !== "assignment" || typeof n.name !== "string") continue;
    const scope = scopeOf(n.id);
    const count = assigned.get(scope) ?? assigned.set(scope, new Map()).get(scope);
    for (const name of n.targets ?? [n.name]) count.set(name, (count.get(name) ?? 0) + 1);
    if (callee === "import" && NAME.test(n.name)) {
      const m = new RegExp(`^\\s*${SPEC}\\s*$`).exec(n.args?.[0] ?? "");
      const file = m ? resolve(m[2], n) : null;
      if (file) bind(scope, n.name, file);
    } else if (callee === "Promise.all" && /^\[[^[\]{}]*\]$/.test(n.name)) {
      const items = /^\s*\[([\s\S]*)\]\s*$/.exec(n.args?.[0] ?? "")?.[1].split(/,(?=\s*import\()/).map((x) => IMPORT.exec(x.replace(/,\s*$/, "")));
      const names = n.name.slice(1, -1).split(",").map((x) => x.trim());
      if (!items?.every(Boolean)) continue;
      names.forEach((name, i) => {
        const file = NAME.test(name) && items[i] ? resolve(items[i][2], n) : null;
        if (file) bind(scope, name, file);
      });
    }
  }

  /** The load a name holds where `node` uses it: the callbacks around it
   *  first (innermost out), then each enclosing function, out to the module. */
  const loadOf = (node, name) => {
    for (const cb of [...(node.inCallback ?? [])].reverse()) {
      const c = cb.call ? callbacks.get(cb.call) : null;
      const params = c?.all.find((x) => x.arg === cb.arg)?.params;
      if (!params || !paramNames(params).has(name)) continue;
      if (!c.file || cb.arg !== 0) return null; // another callback's own parameter
      if (c.first.trim() === name) return { file: c.file, member: null };
      const exported = destructured(c.first)?.get(name);
      return exported ? { file: c.file, member: exported } : null;
    }
    for (let scope = scopeOf(node.id); ; scope = scopeOf(scope)) {
      if (byScope.get(scope)?.has(name)) return assigned.get(scope).get(name) === 1 ? { file: byScope.get(scope).get(name), member: null } : null;
      if (assigned.get(scope)?.has(name) || fnParams.get(scope)?.has(name)) return null;
      if (scope === "module") return null;
    }
  };

  return (node) => {
    const callee = calleeOf(node).trim();
    const direct = DIRECT.exec(callee);
    if (direct) {
      const file = resolve(direct[2] ?? direct[4], node);
      return file ? { file, name: direct[5] } : null;
    }
    const m = /^(?:await\s+)?([A-Za-z_$][\w$]*)(?:\??\.([A-Za-z_$][\w$]*))?$/.exec(callee);
    if (!m) return null;
    const load = loadOf(node, m[1]);
    if (!load) return null;
    // `m.mount()` on the module, or `mount()` taken out of it by the parameter
    const name = m[2] ? (load.member ? null : m[2]) : load.member;
    return name ? { file: load.file, name } : null;
  };
}

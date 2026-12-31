// What a name means across a Godot project's files: the lookup half of the
// GDScript linker (link_gdscript.mjs). No guessing: a name with two answers has
// none, and a value whose type the source does not write has no methods here.
//
// A CLASS is {file, id}: a script (`id` null, its members at top level) or an
// inner class (`id` its class_def). `res://` starts at the folder of the
// nearest project.godot above the file, else at the project root.

const PATH_HEAD = /^(res:\/\/\S+?\.(?:gd|tscn))(?:\.(.+))?$/;
const LOAD_HEAD = /^(?:preload|load)\(\s*["'](res:\/\/[^"']+\.(?:gd|tscn))["']\s*\)(?:\.(.+))?$/;

/** The type inside a written one: `Array[Foo]` and `Dictionary[…]` are the engine's. */
const plainType = (t) => (/^[A-Za-z_][\w.]*$/.test(t) ? t : null);

export class GodotProject {
  constructor(files) {
    this.files = files;
    this.roots = Object.keys(files).filter((f) => /(^|\/)project\.godot$/.test(f))
      .map((f) => f.slice(0, -"project.godot".length)).sort((a, b) => b.length - a.length);
    this.members = new Map();
    this.classNames = new Map(); // "<root> <name>" → [file]
    this.globals = new Map(); // "<root> <name>" → autoload path
    for (const [f, ir] of Object.entries(files)) {
      const script = (ir.nodes ?? []).find((n) => n.scriptClass && n.className);
      if (script) {
        const key = `${this.rootOf(f)} ${script.name}`;
        this.classNames.set(key, [...(this.classNames.get(key) ?? []), f]);
      }
      for (const a of ir.godot?.autoloads ?? []) if (a.global) this.globals.set(`${this.rootOf(f)} ${a.name}`, a.path);
    }
    this.overriders = null;
  }

  rootOf(file) { return this.roots.find((r) => file.startsWith(r)) ?? ""; }

  /** `res://x/y.gd` as a file read here, or null. */
  fileOf(path, from) {
    if (!path?.startsWith("res://")) return null;
    const f = `${this.rootOf(from)}${path.slice(6).split("::")[0]}`;
    return f in this.files ? f : null;
  }

  /** The script a path runs: itself, or the one on a scene's root node. */
  scriptOf(path, from) {
    const f = this.fileOf(path, from);
    if (!f) return null;
    const root = this.files[f].scene?.rootScript;
    return f.endsWith(".tscn") ? (root ? this.fileOf(root, f) : null) : f;
  }

  key(c) { return `${c.file} ${c.id ?? ""}`; }

  /** A class's own members: functions, constants that name files, everything
   *  else declared, inner classes. */
  own(c) {
    const key = this.key(c);
    if (this.members.has(key)) return this.members.get(key);
    const m = { fns: new Map(), imports: new Map(), vars: new Map(), inner: new Map(), def: null };
    for (const n of this.files[c.file].nodes ?? []) {
      if (c.id ? n.id === c.id : n.scriptClass) m.def = n;
      if ((n.parentId ?? null) !== c.id || n.byName) continue;
      if (n.type === "function_def") { if (!m.fns.has(n.name)) m.fns.set(n.name, n); }
      else if (n.type === "class_def" && !n.scriptClass) m.inner.set(n.name, { file: c.file, id: n.id });
      else if (n.type === "import_from") { for (const name of n.names) if (!m.imports.has(name)) m.imports.set(name, n); }
      else if (n.type === "assignment" && !n.augmented && !m.vars.has(n.name)) m.vars.set(n.name, n);
    }
    // a path literal in a constant also makes an import node; the constant's own name wins
    for (const name of m.vars.keys()) m.imports.delete(name);
    this.members.set(key, m);
    return m;
  }

  outer(c) {
    if (!c.id) return null;
    const up = c.id.split("/").slice(0, -1).join("/");
    return { file: c.file, id: up === "module" ? null : up };
  }

  /** The class it extends: a class, "engine", or null when it cannot be told. */
  base(c) {
    const m = this.own(c);
    if (m.base !== undefined) return m.base;
    m.base = "engine"; // a cycle ends here
    const text = m.def?.bases?.[0];
    if (text) {
      const p = PATH_HEAD.exec(text);
      const r = p ? this.path(p[1], p[2], c.file) : this.name(text, c, true);
      m.base = r?.cls ?? (r?.engine ? "engine" : null);
      if (m.base && m.base !== "engine" && this.key(m.base) === this.key(c)) m.base = null;
    }
    return m.base;
  }

  /** The class and its ancestors, nearest first; `open` when one is not known. */
  chain(c) {
    const out = [];
    const seen = new Set();
    let cur = c;
    while (cur && cur !== "engine" && !seen.has(this.key(cur))) {
      seen.add(this.key(cur));
      out.push(cur);
      cur = this.base(cur);
    }
    return { classes: out, open: cur !== "engine" };
  }

  path(path, rest, from) {
    const file = this.scriptOf(path, from);
    if (!file) return null;
    return rest ? this.dig({ file, id: null }, rest.split(".")) : { cls: { file, id: null } };
  }

  /** `Outer.Inner.Third` inside a class already found. */
  dig(cls, segs) {
    let cur = cls;
    for (const [i, s] of segs.entries()) {
      const r = this.memberType(s, cur);
      if (!r?.cls) return r && i === segs.length - 1 ? r : null;
      cur = r.cls;
    }
    return { cls: cur };
  }

  /** What a CLASS-LIKE member of `c` or its bases names: {cls}, {engine}, or
   *  undefined when there is no such member, null when there is and it is not a class. */
  memberType(name, c) {
    for (const k of this.chain(c).classes) {
      const m = this.own(k);
      if (m.inner.has(name)) return { cls: m.inner.get(name) };
      if (m.imports.has(name)) return this.path(m.imports.get(name).module, null, k.file);
      const v = m.vars.get(name);
      if (!v) continue;
      if (v.declares === "enum" || v.declares === "signal") return { engine: true };
      if (v.declares !== "const") return { variable: v, holder: k };
      // a constant holds a script (`const Part = Other.Inner`) or a value of the
      // engine's: GDScript lets nothing else be constant
      const load = LOAD_HEAD.exec(v.preview);
      if (load) return this.path(load[1], load[2], k.file);
      return (plainType(v.preview) && v.preview !== name && this.name(v.preview, k)) || { engine: true };
    }
    return undefined;
  }

  /**
   * A dotted name as code in class `c` reads it. {cls}: a project class;
   * {instance}: an autoload, an object whose class is known exactly;
   * {engine}: the engine's; {variable}: a member holding a value; null: ours,
   * and not settled; undefined: nothing here has the name.
   */
  name(dotted, c, inExtends = false) {
    const [head, ...rest] = dotted.split(".");
    const root = this.rootOf(c.file);
    let r;
    if (inExtends) {
      // a class cannot be found through itself: only what its own file declares
      const m = this.own(c);
      const o = this.outer(c);
      if (m.imports.has(head)) r = this.path(m.imports.get(head).module, null, c.file);
      else if (m.inner.has(head)) r = { cls: m.inner.get(head) };
      else if (o) r = this.memberType(head, o);
    } else for (let k = c; k && r === undefined; k = this.outer(k)) r = this.memberType(head, k);
    if (r === undefined) {
      const named = this.classNames.get(`${root} ${head}`);
      if (named) r = named.length === 1 ? { cls: { file: named[0], id: null } } : { ambiguous: true };
    }
    if (r === undefined && this.globals.has(`${root} ${head}`)) {
      const file = this.scriptOf(this.globals.get(`${root} ${head}`), c.file);
      r = file ? { instance: { file, id: null } } : null;
    }
    if (r === undefined) return /^[A-Z]/.test(head) ? { engine: true } : undefined;
    if (!rest.length || !r) return r;
    if (r.cls) return this.dig(r.cls, rest);
    return r.engine ? r : r.ambiguous ? r : { variable: null };
  }

  /** The function `name` a class has or inherits: {cls, node}, or null + whether its line is fully known. */
  method(c, name) {
    const { classes, open } = this.chain(c);
    for (const k of classes) {
      const node = this.own(k).fns.get(name);
      if (node) return { cls: k, node };
    }
    return { open };
  }

  /** Does any script here define a function of this name? */
  defines(name) {
    this.fnNames ??= new Set(Object.values(this.files).flatMap((ir) => (ir.nodes ?? []).filter((n) => n.type === "function_def").map((n) => n.name)));
    return this.fnNames.has(name);
  }

  /** Every class, each with the ones that extend it, for the override question. */
  overriddenBelow(c, name) {
    if (!this.overriders) {
      this.overriders = new Map();
      for (const [file, ir] of Object.entries(this.files)) {
        for (const n of ir.nodes ?? []) {
          if (n.type !== "class_def") continue;
          const k = { file, id: n.scriptClass ? null : n.id };
          for (const up of this.chain(k).classes.slice(1)) {
            const key = this.key(up);
            this.overriders.set(key, [...(this.overriders.get(key) ?? []), k]);
          }
        }
      }
    }
    return (this.overriders.get(this.key(c)) ?? []).some((k) => this.own(k).fns.has(name));
  }
}

export { LOAD_HEAD, plainType };

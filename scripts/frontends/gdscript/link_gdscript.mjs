#!/usr/bin/env node
// The GDScript linker: which definition each call reaches, over every file of
// the project (stdin {files} → stdout {files}, as the other linkers).
//
// A CALL ENDS IN ONE OF THREE WAYS, and the node says which:
//   linked    a reference edge to the one definition it can reach;
//   engine    `unlinked: "engine"`: Godot's own, or a value of an engine type;
//   a GAP     `unlinked: <why>`. It may reach project code and the source, as
//             read so far, does not say where:
//               receiver-untyped     x.f(), and no type is written for x
//               receiver-wider       the type written for x has no f (x: Node, or a
//                                    base script) and a script here defines f: x
//                                    may be one
//               receiver-expression  a().f(), $Node.f(), list[i].f()
//               overridden           f() on self or on a typed value, and a script
//                                    that extends that class defines its own f
//               computed-path        load(path), and path is not a constant
//               not-found            nothing answers to the name
//               ambiguous            two scripts share the class_name
//
// A WRITTEN TYPE is followed (types.mjs): a variable's, a member's, a declared
// return, an element of a typed array. A receiver gap is one only when some
// script here defines a function of that name; else the call is the engine's.
//
// A signal's `connect(f)` gets a call to f inside it (`onSignal`), marked as run
// later: it runs when the signal fires. NAMED LIMIT: `emit()` is not joined to
// the functions connected, because which object connected is not written.
//
// It also writes what the source implies and no node held: an import_from
// (`byName`) for a script used by its class_name or autoload name, `aliasTarget`
// on every import whose file was read, and in a scene or an autoload the calls
// the ENGINE makes into the attached script (`byEngine`).
//
// IDEMPOTENT: everything it wrote before is taken out first, because one edited
// file can change what a name means in another.

import { GodotProject, LOAD_HEAD, plainType } from "./project.mjs";
import { TypeReader } from "./types.mjs";
import { ENGINE_CALLBACKS, VALUE_TYPES, effectKindForCallee } from "./tables.mjs";

const PATH_ONLY = /^res:\/\/\S+?\.(?:gd|tscn)/;
const CALL_NODES = new Set(["call", "assignment", "return_stmt"]);
const calleeOf = (n) => (n.type === "call" ? n.funcName : n.callTarget) ?? null;

function reset(ir) {
  const added = new Set((ir.nodes ?? []).filter((n) => n.byName || n.byEngine || n.onSignal).map((n) => n.id));
  ir.nodes = (ir.nodes ?? []).filter((n) => !n.byName && !n.byEngine && !n.onSignal);
  ir.edges = (ir.edges ?? []).filter((e) => e.type !== "reference" && !added.has(e.target));
  for (const n of ir.nodes) {
    delete n.unlinked;
    delete n.aliasTarget;
    if (CALL_NODES.has(n.type)) { delete n.effectKind; if (n.type === "call") n.isEffect = false; }
  }
}

/** The class and function a node is written in: {cls, fn}. */
function homeOf(byId, file, n) {
  let fn = null;
  for (let p = n.parentId; p; p = byId.get(p)?.parentId) {
    const x = byId.get(p);
    if (!x) break;
    if (x.type === "function_def" && !fn) fn = x;
    if (x.type === "class_def") return { cls: { file, id: x.id }, fn };
  }
  return { cls: { file, id: null }, fn };
}

export function linkFiles(files) {
  const mine = Object.fromEntries(Object.entries(files).filter(([, ir]) => ir?.language === "gdscript"));
  if (!Object.keys(mine).length) return files;
  for (const ir of Object.values(mine)) reset(ir);
  const g = new GodotProject(mine);
  const types = new TypeReader(g);

  const to = ({ cls, node }) => ({ file: cls.file, id: node.id, name: node.name });
  /** `X.new()`: its own _init, else the class itself. */
  const made = (cls) => {
    const init = g.own(cls).fns.get("_init");
    const def = init ?? g.own(cls).def;
    return def ? { file: cls.file, id: def.id, name: init ? "_init" : def.name } : { gap: "not-found" };
  };
  /** A function called on self from code in `cls`. */
  const onSelf = (cls, name, exact = false) => {
    const hit = g.method(cls, name);
    if (!hit.node) return hit.open ? { gap: "not-found" } : { engine: true };
    return !exact && !hit.node.isStatic && g.overriddenBelow(cls, name) ? { gap: "overridden" } : to(hit);
  };
  /** `name()` on a value types.mjs read; `none` = the gap when it read nothing. */
  const onValue = (v, name, none) => {
    if (v?.classRef) return onClass({ cls: v.classRef }, name);
    if (v?.cls) {
      const hit = onSelf(v.cls, name, v.exact);
      return hit.engine && !v.exact && g.defines(name) ? { gap: "receiver-wider" } : hit;
    }
    if (v?.ambiguous) return { gap: "ambiguous" };
    if (v?.list || v?.dict || v?.engineClass || VALUE_TYPES.has(v?.engine) || !g.defines(name)) return { engine: true };
    return { gap: v?.engine ? "receiver-wider" : none };
  };

  /** Where a call goes: a definition, {engine}, or {gap}. */
  function resolve(n, callee, home) {
    const { cls, fn } = home;
    if (callee === "super") {
      const up = g.base(cls);
      if (up === "engine") return { engine: true };
      return up && fn ? onSelf(up, fn.name, true) : { gap: "not-found" };
    }
    if (/^super\.\w+$/.test(callee) || /^\.\w+$/.test(callee)) {
      const up = g.base(cls);
      return up === "engine" ? { engine: true } : up ? onSelf(up, callee.split(".")[1], true) : { gap: "not-found" };
    }
    if (/^self\.\w+$/.test(callee)) return onSelf(cls, callee.slice(5));
    if (/^\w+$/.test(callee)) {
      if (callee === "load" && n.args?.[0] && !/^["'&]/.test(n.args[0])) {
        const named = plainType(n.args[0]) ? g.name(n.args[0], cls) : null;
        return named?.engine ? { engine: true } : { gap: "computed-path" };
      }
      const own = onSelf(cls, callee);
      if (!own.engine) return own;
      // an inner class may call the outer script's static functions
      for (let o = g.outer(cls); o; o = g.outer(o)) {
        const hit = g.method(o, callee);
        if (hit.node?.isStatic) return to(hit);
      }
      return own;
    }
    const load = LOAD_HEAD.exec(callee);
    if (load?.[2] && !/[^\w.]/.test(load[2])) {
      const segs = load[2].split(".");
      const name = segs.pop();
      if (load[1].endsWith(".tscn")) return { engine: true }; // a PackedScene's own methods
      return onClass(g.path(load[1], segs.join(".") || null, cls.file), name);
    }
    // a method of a literal: "text %s".format(…), [1, 2].has(…)
    if (/^(["'&^[{]|\d)/.test(callee) && !/[)\]}]\.\w+\(/.test(callee) && /^(&?"[^"]*"|&?'[^']*'|\[[^\]]*\]|\{[^}]*\})\.\w+$/.test(callee)) return { engine: true };
    const plain = /^[\w.]+$/.test(callee);
    if (n.receiverDecl !== undefined || !plain) {
      return onValue(types.read(n.receiverDecl, cls), callee.slice(callee.lastIndexOf(".") + 1), plain ? "receiver-untyped" : "receiver-expression");
    }

    const cut = callee.lastIndexOf(".");
    const recv = callee.slice(0, cut);
    const name = callee.slice(cut + 1);
    const r = g.name(recv, cls);
    // a member, or an engine property: what it holds is written, or it is a gap
    if (recv.startsWith("self.") || r === undefined || (r && "variable" in r)) return onValue(types.read(`=${recv}`, cls), name, "receiver-untyped");
    // a constant that names a scene holds a PackedScene, not the script on it
    const con = !recv.includes(".") && g.chain(cls).classes.map((k) => g.own(k).imports.get(recv)).find(Boolean);
    if (con && con.module.endsWith(".tscn")) return { engine: true };
    if (r?.instance) {
      const hit = g.method(r.instance, name);
      return hit.node ? to(hit) : hit.open ? { gap: "not-found" } : { engine: true };
    }
    return onClass(r, name);
  }
  /** `Class.f()`: a constructor, a static function, or one of Object's own. */
  function onClass(r, name) {
    if (r?.ambiguous) return { gap: "ambiguous" };
    if (r?.engine) return { engine: true };
    if (!r?.cls) return { gap: "not-found" };
    if (name === "new") return made(r.cls);
    const hit = g.method(r.cls, name);
    return hit.node ? to(hit) : hit.open ? { gap: "not-found" } : { engine: true };
  }
  /** The function a connect() is handed, or null: `=f`, `=x.f`. */
  function connected(text, cls) {
    const cut = text.lastIndexOf(".");
    if (cut < 0) return onSelf(cls, text.slice(1));
    const v = types.read(text.slice(0, cut), cls);
    return v ? onValue(v, text.slice(cut + 1), "receiver-untyped") : null;
  }

  const link = (ir, rel, source, hit) => ir.edges.push({
    source, target: hit.id, type: "reference",
    ...(hit.file === rel ? {} : { targetFile: hit.file, qualifiedTarget: `${files[hit.file].modulePath ?? hit.file}:${hit.name}` }),
  });

  for (const [rel, ir] of Object.entries(mine)) {
    const byId = new Map(ir.nodes.map((n) => [n.id, n]));
    const handlers = [];
    for (const n of ir.nodes) {
      if (n.type === "import_from") {
        const f = g.fileOf(PATH_ONLY.exec(n.module)?.[0] ?? n.module, rel);
        if (f) n.aliasTarget = f;
        continue;
      }
      const callee = CALL_NODES.has(n.type) ? calleeOf(n) : null;
      if (!callee) continue;
      const home = homeOf(byId, rel, n);
      const hit = resolve(n, callee, home);
      if (hit.id) { link(ir, rel, n.id, hit); continue; }
      const handler = n.connects ? connected(n.connects, home.cls) : null;
      if (handler?.id) handlers.push([n, handler]);
      n.unlinked = hit.gap ?? "engine";
      const effect = hit.engine ? effectKindForCallee(callee) : null;
      if (effect) { n.effectKind = effect; if (n.type === "call") n.isEffect = true; }
    }
    for (const [n, handler] of handlers) {
      const id = `${n.id}/${handler.name}.on_signal.call`;
      const { line, endLine, col, endCol } = n;
      ir.nodes.push({
        id, type: "call", parentId: n.id, line, endLine, col, endCol, funcName: handler.name, args: [], isEffect: false,
        nested: true, nestedDepth: 1, onSignal: true, inCallback: [{ by: calleeOf(n), arg: 0, runs: "later" }],
      });
      ir.edges.push({ source: n.id, target: id, type: "contains" });
      link(ir, rel, id, handler);
    }
    // the scripts it uses by a global name, one import each
    const have = new Set(ir.nodes.map((n) => n.aliasTarget).filter(Boolean));
    for (const { name, line } of ir.globalNames ?? []) {
      const root = g.rootOf(rel);
      const cls = g.classNames.get(`${root} ${name}`);
      const auto = g.globals.get(`${root} ${name}`);
      const target = cls?.length === 1 ? cls[0] : auto ? g.fileOf(auto, rel) : null;
      if (!target || target === rel || have.has(target)) continue;
      have.add(target);
      ir.nodes.push({
        id: `module/${name}.by_name.import_from`, type: "import_from", parentId: null, line, endLine: line, col: 0, endCol: 0,
        module: `res://${target.slice(root.length)}`, names: [name], aliasTarget: target, byName: true,
      });
    }
  }

  // ── what the engine calls ────────────────────────────────────────────
  // The object's class is known EXACTLY here (the scene and project.godot say
  // which script it is), so a call its base makes on self has one answer even
  // where `overridden` is right for the base script alone.
  const engineCalls = (ir, rel, parentId, line, cls, tag = "") => {
    const { classes } = g.chain(cls);
    const seen = new Set();
    const queue = [];
    const call = (name, hit, prefix) => {
      if (seen.has(`${prefix}${name}`)) return;
      seen.add(`${prefix}${name}`);
      const id = `${parentId ?? "module"}/${tag}${prefix}${name}.call`;
      ir.nodes.push({ id, type: "call", parentId, line, endLine: line, col: 0, endCol: 0, funcName: name, args: [], isEffect: false, byEngine: true });
      link(ir, rel, id, to(hit));
      queue.push(hit);
    };
    for (const name of ENGINE_CALLBACKS) { const hit = g.method(cls, name); if (hit.node) call(name, hit, ""); }
    // the object is made even when its script has no callback of its own
    if (!queue.length) {
      const def = g.own(cls).def;
      const id = `${parentId ?? "module"}/${tag}new.call`;
      ir.nodes.push({ id, type: "call", parentId, line, endLine: line, col: 0, endCol: 0, funcName: "new", args: [], isEffect: false, byEngine: true });
      link(ir, rel, id, { file: cls.file, id: def.id, name: def.name });
    }
    const walked = new Set();
    while (queue.length) {
      const { cls: at, node } = queue.shift();
      const key = `${at.file} ${node.id}`;
      if (walked.has(key) || !classes.some((c) => g.key(c) === g.key(at))) continue;
      walked.add(key);
      for (const n of files[at.file].nodes) {
        if (!CALL_NODES.has(n.type) || !n.id.startsWith(`${node.id}/`)) continue;
        const name = /^(?:self\.)?(\w+)$/.exec(calleeOf(n) ?? "")?.[1];
        if (!name) continue;
        const hit = g.method(cls, name);
        if (!hit.node) continue;
        if (n.unlinked === "overridden") call(name, hit, "self.");
        else if (n.unlinked === undefined) queue.push(hit);
      }
    }
  };
  for (const [rel, ir] of Object.entries(mine)) {
    const done = new Set();
    for (const s of ir.scene?.scripts ?? []) {
      const file = g.fileOf(s.path, rel);
      if (!file || done.has(file)) continue;
      done.add(file);
      // a second script in the scene gets ids of its own
      engineCalls(ir, rel, null, s.line, { file, id: null }, done.size > 1 ? `${done.size}.` : "");
    }
    for (const a of ir.godot?.autoloads ?? []) {
      const file = g.scriptOf(a.path, rel);
      if (file) engineCalls(ir, rel, a.node, a.line, { file, id: null });
    }
    for (const n of ir.nodes) if (n.byEngine && n.parentId) ir.edges.push({ source: n.parentId, target: n.id, type: "contains" });
  }
  return files;
}

// Main guard by this file's NAME (see link_rust.mjs).
if (process.argv[1] && /link_gdscript\.mjs$/.test(process.argv[1])) {
  let raw = "";
  process.stdin.setEncoding("utf-8");
  for await (const chunk of process.stdin) raw += chunk;
  process.stdout.write(JSON.stringify({ files: linkFiles(JSON.parse(raw).files ?? {}) }));
}

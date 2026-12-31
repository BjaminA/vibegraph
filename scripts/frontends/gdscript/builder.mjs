// GDScript → IR 2.0 nodes for ONE .gd file (h036, stage A: files and
// references). What a name means outside this file is the linker's question.
//
//   func f(a, b: int = 1) -> R:     function_def at top level (module/f.fn),
//                                   as in Python: a script IS a class, and its
//                                   functions are that class's methods
//   the script itself               one class_def, `scriptClass: true`, named by
//                                   class_name, else by the file; `bases` holds
//                                   its `extends` as written
//   class Inner extends B:          class_def, methods inside it
//   signal s(n) · const C = … ·     assignment with `declares: "signal" |
//   enum E {…}                      "const" | "enum"`
//   preload("res://x.gd"), load(…)  import_from (module "res://x.gd"). A bare
//                                   path literal of a script or scene is one
//                                   too: a path is written to be loaded
//   var x = f() / x += f()          assignment, the call its `callTarget`
//   return f()                      return_stmt with `callTarget`
//   any other call, wherever it sits  a `call` node of its own
//   if / elif / match               if_stmt (match arms flat, the switch rule)
//   for / while                     for_loop / while_loop
//   property set: / get: bodies     function_def named `hp.set` / `hp.get`
//
// EVALUATION ORDER decides the parent of a call: an `if` test and a `for`
// iterable run once, before the container, so they sit outside it; a `while`
// test runs every time, so it sits inside.
//
// A receiver is never guessed. A call on a local, a parameter or an expression
// carries `receiverDecl`: the type written for it (names.mjs, read by
// types.mjs), "" for a variable with none. Members are the linker's to read,
// because a base script may hold them. `connects` names the function a
// signal's connect() is handed, spelled the same way.
//
// NAMED LIMIT: a lambda's body is walked where it is written, whether or not
// anything calls it (the Rust closure rule).

import { docFromComments } from "../doc_comments.mjs";
import { awaits, connectHandler, globalNames, heldType, iteratedType, parameterName, receiverHead, scriptDoc, stringValue, typeOf, writtenType } from "./names.mjs";

const PREVIEW_MAX = 80;
/** A complete path to a file this frontend reads. Images, sounds, shaders and
 *  fonts are assets: named in the source, not part of the code graph. */
export const CODE_PATH = /^res:\/\/[^\s"'%{}]+\.(gd|tscn)$/;
const VALUE_KIND = {
  string: "string", string_name: "string", integer: "scalar", float: "scalar",
  true: "scalar", false: "scalar", null: "scalar", array: "list", dictionary: "dict",
};

export class GdBuilder {
  constructor(source, fileName) {
    this.source = source;
    this.text = (n) => source.slice(n.startIndex, n.endIndex);
    this.fileName = fileName;
    this.nodes = [];
    this.edges = [];
    this.symbolIndex = [];
    this.counters = new Map();
    this.dropped = 0;
    /** The locals in scope where the walk is: name → its written type ("" = none). */
    this.locals = new Map();
    /** Where a lambda's statements hang: the enclosing block, not the call it is an argument of. */
    this.scope = null;
    /** Names used without being declared here: a class_name, an autoload or the engine's. */
    this.globals = new Map();
    this.inLambda = false;
  }

  preview(n) { return this.text(n).replace(/\s+/g, " ").slice(0, PREVIEW_MAX); }
  safeName(name) { return String(name).replace(/[^\w.$-]+/g, "_").slice(0, 60) || "_"; }

  id(parentId, base, anon = false) {
    const key = `${parentId ?? "module"} ${anon ? "@" : ""}${base}`;
    const k = this.counters.get(key) ?? 0;
    this.counters.set(key, k + 1);
    return `${parentId ?? "module"}/${anon ? `${base}@${k}` : k ? `${base}@${k}` : base}`;
  }

  pos(n) {
    return {
      line: n.startPosition.row + 1, endLine: n.endPosition.row + 1,
      col: n.startPosition.column, endCol: n.endPosition.column,
    };
  }

  emit(node) {
    this.nodes.push(node);
    if (node.parentId) this.edges.push({ source: node.parentId, target: node.id, type: "contains" });
    return node;
  }

  symbol(kind, node, n, signature) {
    this.symbolIndex.push({
      sym: `${kind === "method" ? "function" : kind}:${node.name}`, kind, name: node.name, scope: node.parentId ?? "module",
      loc: { line: node.line, endLine: node.endLine, col: node.col, endCol: node.endCol },
      signature, docstring: node.docstring ?? null, source: this.text(n),
    });
  }

  // ── the script and its members ─────────────────────────────────────

  build(root) {
    this.scriptClass(root);
    this.globals = globalNames(root, this.text);
    this.members(root.namedChildren, null);
  }

  scriptClass(root) {
    const kids = root.namedChildren;
    const named = kids.find((c) => c.type === "class_name_statement");
    const ext = kids.find((c) => c.type === "extends_statement") ?? named?.childForFieldName("extends");
    const at = named ?? ext;
    const name = named?.childForFieldName("name");
    const node = this.emit({
      id: this.id(null, `${this.safeName(name ? this.text(name) : this.fileName)}.class`),
      type: "class_def", parentId: null,
      ...(at ? this.pos(at) : { line: 1, endLine: 1, col: 0, endCol: 0 }),
      name: name ? this.text(name) : this.fileName,
      bases: ext ? [this.baseOf(ext)] : [], docstring: scriptDoc(at, kids, this.source), scriptClass: true,
      ...(name ? { className: true } : {}),
    });
    this.symbolIndex.push({
      sym: `class:${node.name}`, kind: "class", name: node.name, scope: "module",
      loc: { line: node.line, endLine: node.endLine, col: node.col, endCol: node.endCol },
      signature: `${name ? "class_name" : "script"} ${node.name}${node.bases[0] ? ` extends ${node.bases[0]}` : ""}`,
      docstring: node.docstring, bases: node.bases, source: at ? this.text(at) : "",
    });
    if (ext) this.pathLiterals(ext, null, true);
  }

  /** `extends "res://a.gd".Inner` → `res://a.gd.Inner` keeps its quotes off;
   *  the linker splits a path from what follows it. */
  baseOf(ext) {
    const t = ext.type === "extends_statement" ? this.text(ext).replace(/^extends\s+/, "") : this.text(ext);
    return t.trim().replace(/^(["'])(.*?)\1/, "$2");
  }

  members(kids, classId) {
    this.scope = classId;
    for (const c of kids) this.member(c, classId);
  }

  member(c, classId) {
    switch (c.type) {
      case "function_definition": case "constructor_definition": return this.func(c, classId);
      case "class_definition": return this.innerClass(c, classId);
      case "signal_statement": case "enum_definition": return this.declaration(c, classId);
      case "const_statement": case "variable_statement": return this.variable(c, classId, true);
      case "extends_statement": case "class_name_statement": case "comment": case "annotation": case "annotations":
      case "pass_statement": case "region_start": case "region_end": return undefined;
      default: return this.statement(c, classId);
    }
  }

  innerClass(n, parentId) {
    const name = n.childForFieldName("name");
    if (!name) return;
    const ext = n.childForFieldName("extends");
    const node = this.emit({
      id: this.id(parentId, `${this.safeName(this.text(name))}.class`),
      type: "class_def", parentId, ...this.pos(n), name: this.text(name),
      bases: ext ? [this.baseOf(ext)] : [], docstring: docFromComments(n, this.source),
    });
    this.symbol("class", node, n, `class ${node.name}${node.bases[0] ? ` extends ${node.bases[0]}` : ""}`);
    if (ext) this.pathLiterals(ext, parentId, true);
    this.members(n.childForFieldName("body")?.namedChildren ?? [], node.id);
    this.scope = parentId;
  }

  declaration(n, parentId) {
    const name = n.childForFieldName("name");
    const what = n.type === "signal_statement" ? "signal" : "enum";
    const node = this.emit({
      id: this.id(parentId, `${this.safeName(name ? this.text(name) : what)}.assign`),
      type: "assignment", parentId, ...this.pos(n),
      name: name ? this.text(name) : "", valueKind: "other", preview: this.preview(n), declares: what,
    });
    if (name) this.symbol("variable", node, n, this.preview(n));
    this.walk(n, parentId);
  }

  func(n, classId) {
    const nameNode = n.childForFieldName("name");
    const isStatic = n.children.some((c) => c.type === "static_keyword" || c.type === "static");
    this.defineFunction(nameNode ? this.text(nameNode) : "_init", n, classId, {
      params: n.childForFieldName("parameters"), body: n.childForFieldName("body"),
      returns: n.childForFieldName("return_type"), isStatic,
    });
    // `func _init(a).(b)`: Godot 3's call to the base constructor
    const baseArgs = n.childForFieldName("arguments");
    if (baseArgs) this.walk(baseArgs, classId);
  }

  defineFunction(name, n, classId, { params, body, returns, isStatic, doc }) {
    const list = (params?.namedChildren ?? []).map((p) => this.text(p).replace(/\s+/g, " ").slice(0, 60));
    const node = this.emit({
      id: this.id(classId, `${this.safeName(name)}.fn`),
      type: "function_def", parentId: classId, ...this.pos(n), name, params: list,
      docstring: doc === undefined ? docFromComments(n, this.source) : doc,
      isAsync: awaits(body), ...(returns ? { returns: this.text(returns) } : {}), ...(isStatic ? { isStatic: true } : {}),
    });
    this.symbol(classId ? "method" : "function", node, n,
      `${isStatic ? "static " : ""}func ${name}(${list.join(", ")})${returns ? ` -> ${this.text(returns)}` : ""}`);
    const before = [this.locals, this.scope, this.inLambda];
    this.inLambda = false;
    this.locals = new Map();
    this.bindParams(params);
    this.scope = node.id;
    // a default value runs when the caller leaves the argument out
    if (params) this.walk(params, node.id);
    this.block(body, node.id);
    [this.locals, this.scope, this.inLambda] = before;
  }

  bindParams(params) {
    for (const p of params?.namedChildren ?? []) {
      const id = parameterName(p);
      if (id) this.local(id, writtenType(p, this.text, this.locals));
    }
  }

  local(nameNode, type) { this.locals.set(this.text(nameNode), heldType(type)); }

  /** Walk something whose locals end with it. */
  scoped(run) { const keep = this.locals; this.locals = new Map(keep); run(); this.locals = keep; }

  // ── imports ────────────────────────────────────────────────────────

  importPath(path, n, parentId, names) {
    const stem = path.split("/").pop().replace(/\.\w+$/, "");
    this.emit({
      id: this.id(parentId, `${this.safeName(names?.[0] ?? stem)}.import_from`),
      type: "import_from", parentId, ...this.pos(n), module: path, names: names ?? [stem],
    });
  }

  /** Path literals written anywhere under `n`, for a node whose calls are not walked. */
  pathLiterals(n, parentId, inExtends = false) {
    for (const c of n.type === "string" ? [n] : n.descendantsOfType("string")) {
      const p = stringValue(this.text(c));
      if (p && (inExtends ? p.startsWith("res://") : CODE_PATH.test(p))) this.importPath(p, c, parentId);
    }
  }

  /** The path of `preload("…")` / `load("…")` when it is a script or a scene. */
  loadPath(n) {
    if (n?.type !== "call" || !/^(preload|load)$/.test(this.calleeName(n))) return null;
    const p = stringValue(this.text(n.childForFieldName("arguments")?.namedChildren[0] ?? n));
    return p && CODE_PATH.test(p) ? p : null;
  }

  // ── expressions ────────────────────────────────────────────────────

  calleeName(call) { const f = call.namedChildren[0]; return f && f.type !== "arguments" ? this.text(f) : ""; }

  /** `await x`, `(x)` → x: the value is what is inside. */
  unwrap(n) {
    while (n && (n.type === "await_expression" || n.type === "parenthesized_expression") && n.namedChildren.length === 1) n = n.namedChildren[0];
    return n;
  }

  /** The call a value IS, or null: `f(x)`, `a.f(x)`, not `a.f(x).y`. A
   *  load of a script or a scene is an import, not a call. */
  callIn(n) {
    if (!n || this.loadPath(n)) return null;
    if (n.type === "call" || n.type === "base_call") return n;
    return n.type === "attribute" && n.lastNamedChild?.type === "attribute_call" ? n : null;
  }

  /** The parts of a call: its name as written, its arguments, where it ends. For a chain, `upto` is the attribute_call's index. */
  parts(n, upto = n.namedChildCount - 1) {
    if (n.type === "call" || n.type === "base_call") {
      const args = n.childForFieldName("arguments");
      const callee = `${n.type === "base_call" ? "." : ""}${this.calleeName(n)}`;
      return { callee, args, end: n, ...(callee === "connect" ? { connects: connectHandler(args, this.text, this.locals) } : {}) };
    }
    const link = n.namedChild(upto);
    const name = this.text(link.namedChildren[0]);
    const head = receiverHead(n);
    const recv = this.source.slice(head.startIndex, n.namedChild(upto - 1).endIndex).replace(/\s+/g, " ");
    // a plain dotted receiver is kept whole; an expression is cut from the left
    const shown = recv.length > PREVIEW_MAX ? `…${recv.slice(-PREVIEW_MAX)}` : recv;
    const out = { callee: `${shown}.${name}`, args: link.childForFieldName("arguments"), end: link, chain: { n, upto: upto - 1 } };
    const plain = /^[A-Za-z_][\w.]*$/.test(recv);
    if (!plain || this.locals.has(recv.split(".")[0])) {
      const type = upto === 1 ? typeOf(head, this.text, this.locals) : typeOf(n, this.text, this.locals, upto - 1);
      if (type || plain) out.receiverDecl = type;
    }
    if (name === "connect") out.connects = connectHandler(out.args, this.text, this.locals);
    return out;
  }

  callFields(p) {
    const args = (p.args?.namedChildren ?? []).map((a) => this.text(a).replace(/\s+/g, " ").slice(0, PREVIEW_MAX));
    return { args, ...(p.receiverDecl !== undefined ? { receiverDecl: p.receiverDecl } : {}), ...(p.connects ? { connects: p.connects } : {}) };
  }

  /** Mint one call and everything evaluated for it. */
  mintCall(n, parentId, { upto, depth = 0 } = {}) {
    const p = this.parts(n, upto);
    const pos = this.pos(n);
    const { args, ...recv } = this.callFields(p);
    const node = this.emit({
      id: this.id(parentId, `${this.safeName(p.callee)}.call`), type: "call", parentId,
      ...pos, endLine: p.end.endPosition.row + 1, endCol: p.end.endPosition.column,
      funcName: p.callee, args, isEffect: false, ...recv,
      preview: this.source.slice(n.startIndex, p.end.endIndex).replace(/\s+/g, " ").slice(0, PREVIEW_MAX),
      ...(depth ? { nested: true, nestedDepth: depth } : {}),
    });
    this.inside(p, node, depth + 1);
  }

  /** The calls a call's receiver and arguments make, as its nested children. */
  inside(p, node, depth) {
    const before = this.nodes.length;
    if (p.chain) this.chain(p.chain.n, p.chain.upto, node.id, depth);
    if (p.args) this.walk(p.args, node.id, depth);
    if (this.nodes.slice(before).some((x) => x.nested)) { node.nestsInnerCalls = true; node.nestExtracted = true; }
  }

  /** A chain up to child `upto`: its last call, or (none) its parts. */
  chain(n, upto, parentId, depth) {
    for (let i = upto; i > 0; i--) {
      const c = n.namedChild(i);
      if (c.type === "attribute_call") return this.mintCall(n, parentId, { upto: i, depth });
      if (c.type === "attribute_subscript") this.walk(c, parentId, depth);
    }
    this.expr(n.namedChild(0), parentId, depth);
  }

  /** Mint what an expression calls and loads. */
  expr(n, parentId, depth = 0) {
    if (!n) return;
    const path = this.loadPath(n);
    if (path) return this.importPath(path, n, parentId);
    switch (n.type) {
      case "call": case "base_call": return this.mintCall(n, parentId, { depth });
      case "attribute": return this.chain(n, n.namedChildCount - 1, parentId, depth);
      case "string": return this.pathLiterals(n, this.scope);
      case "lambda": {
        this.walk(n.childForFieldName("parameters"), this.scope);
        const outer = this.inLambda;
        this.inLambda = true;
        this.scoped(() => { this.bindParams(n.childForFieldName("parameters")); this.block(n.childForFieldName("body"), this.scope); });
        this.inLambda = outer;
        return undefined;
      }
      default: return this.walk(n, parentId, depth);
    }
  }

  walk(n, parentId, depth = 0) { for (const c of n?.namedChildren ?? []) this.expr(c, parentId, depth); }

  /** The call a node's value is, put on the node itself; the rest inside it. */
  valueCall(value, node) {
    const call = this.callIn(this.unwrap(value));
    if (!call) return null;
    const p = this.parts(call);
    const { args, ...recv } = this.callFields(p);
    Object.assign(node, { callTarget: p.callee, ...recv }, node.type === "assignment" && args.length ? { args } : {});
    return p;
  }

  // ── statements ─────────────────────────────────────────────────────

  block(body, parentId) {
    const keep = this.scope;
    this.scope = parentId;
    this.scoped(() => { for (const c of body?.namedChildren ?? []) this.statement(c, parentId); });
    this.scope = keep;
  }

  statement(n, parentId) {
    if (n.type === "ERROR" || n.isMissing) { this.dropped += 1; return undefined; }
    switch (n.type) {
      case "comment": case "pass_statement": case "break_statement": case "continue_statement": case "breakpoint_statement": return undefined;
      case "variable_statement": case "const_statement": return this.variable(n, parentId, false);
      case "expression_statement": {
        const e = n.namedChildren[0];
        if (e?.type === "assignment" || e?.type === "augmented_assignment") return this.assign(e, n, parentId);
        return this.walk(n, parentId);
      }
      case "assignment": case "augmented_assignment": return this.assign(n, n, parentId);
      case "return_statement": return this.returns(n, parentId);
      case "if_statement": case "elif_clause": return this.ifs(n, parentId);
      case "for_statement": case "while_statement": return this.loop(n, parentId);
      case "match_statement": return this.match(n, parentId);
      default: return this.expr(n, parentId);
    }
  }

  bind(name, value, n, parentId, extra) {
    const v = this.unwrap(value);
    const node = {
      id: this.id(parentId, `${this.safeName(name)}.assign`), type: "assignment", parentId, ...this.pos(n), name,
      valueKind: this.callIn(v) ? "call" : VALUE_KIND[v?.type] ?? "other",
      preview: value ? this.preview(value) : "", ...extra,
    };
    const p = value ? this.valueCall(value, node) : null;
    this.emit(node);
    if (p) this.inside(p, node, 1);
    else if (value) this.expr(v, parentId);
  }

  variable(n, parentId, member) {
    const nameNode = n.childForFieldName("name");
    const name = nameNode ? this.text(nameNode) : "_";
    const value = n.childForFieldName("value");
    const type = n.childForFieldName("type");
    const isConst = n.type === "const_statement";
    const written = writtenType(n, this.text, this.locals);
    const ann = n.childForFieldName("annotations");
    if (ann) this.walk(ann, parentId);
    const path = this.loadPath(this.unwrap(value));
    // `const X = preload("res://x.gd")` IS the import of x.gd as X
    if (path && isConst) this.importPath(path, n, parentId, [name]);
    else {
      this.bind(name, value, n, parentId, {
        ...(type && type.type !== "inferred_type" ? { annotation: this.text(type) } : {}),
        ...(member && type?.type === "inferred_type" && written ? { inferredType: written } : {}),
        ...(isConst ? { declares: "const" } : {}),
      });
    }
    if (!member && nameNode) this.local(nameNode, written);
    const accessors = n.childForFieldName("setget");
    for (const a of accessors?.namedChildren ?? []) {
      const which = a.type === "set_body" ? "set" : a.type === "get_body" ? "get" : null;
      if (which) this.defineFunction(`${name}.${which}`, a, parentId, { params: a.namedChildren.find((c) => c.type === "parameters"), body: a.childForFieldName("body"), doc: null });
    }
  }

  assign(e, n, parentId) {
    const left = e.childForFieldName("left");
    // `a.b[f()] = …`: the target's own calls run too
    if (left && left.type !== "identifier") this.expr(left, parentId);
    const op = e.type === "augmented_assignment" ? /^[^\w\s"'(]+=/.exec(this.source.slice(left.endIndex, e.endIndex).trim())?.[0] : null;
    this.bind(left ? this.preview(left) : "_", e.childForFieldName("right"), n, parentId, op ? { augmented: op } : {});
  }

  returns(n, parentId) {
    const value = n.namedChildren.find((c) => c.type !== "comment");
    // a lambda's return leaves the lambda, not the function it is written in
    if (this.inLambda) return this.expr(value, parentId);
    const node = { id: this.id(parentId, "return", true), type: "return_stmt", parentId, ...this.pos(n), value: value ? this.preview(value) : null };
    const p = value ? this.valueCall(value, node) : null;
    this.emit(node);
    if (p) this.inside(p, node, 1);
    else if (value) this.expr(this.unwrap(value), parentId);
    return undefined;
  }

  ifs(n, parentId, rest = null) {
    const cond = n.childForFieldName("condition");
    const arms = rest ?? n.namedChildren.filter((c) => c.type === "elif_clause" || c.type === "else_clause");
    const [next, ...after] = arms;
    if (cond) this.expr(cond, parentId);
    const node = this.emit({
      id: this.id(parentId, "if", true), type: "if_stmt", parentId, ...this.pos(n),
      condition: cond ? this.text(cond).replace(/\s+/g, " ") : "", hasElse: !!next,
      ...(next ? { elseLine: next.startPosition.row + 1 } : {}),
    });
    this.block(n.childForFieldName("body"), node.id);
    // an elif nests in the arm before it, the shape the other frontends give
    if (next?.type === "elif_clause") { const keep = this.scope; this.scope = node.id; this.ifs(next, node.id, after); this.scope = keep; }
    else if (next) this.block(next.childForFieldName("body"), node.id);
  }

  loop(n, parentId) {
    const isFor = n.type === "for_statement";
    const left = n.childForFieldName("left");
    const test = n.childForFieldName(isFor ? "right" : "condition");
    if (isFor && test) this.expr(test, parentId);
    const text = test ? this.text(test).replace(/\s+/g, " ") : "";
    const node = this.emit({
      id: this.id(parentId, isFor ? "for" : "while", true), type: isFor ? "for_loop" : "while_loop", parentId, ...this.pos(n),
      ...(isFor ? { target: left ? this.text(left) : "_", iterName: text, iterSep: "in" } : { condition: text }),
    });
    if (!isFor && test) this.expr(test, node.id);
    this.scoped(() => {
      if (isFor && left) this.local(left, writtenType(n, this.text) || iteratedType(test, this.text, this.locals));
      this.block(n.childForFieldName("body"), node.id);
    });
  }

  match(n, parentId) {
    const value = n.childForFieldName("value");
    if (value) this.expr(value, parentId);
    const node = this.emit({
      id: this.id(parentId, "if", true), type: "if_stmt", parentId, ...this.pos(n),
      condition: `match ${value ? this.text(value).replace(/\s+/g, " ") : ""}`.trim(), hasElse: false,
    });
    for (const arm of n.childForFieldName("body")?.namedChildren ?? []) {
      const body = arm.childForFieldName("body");
      this.scoped(() => {
        for (const b of arm.descendantsOfType("pattern_binding")) if (b.namedChildren[0] && b.startIndex < (body?.startIndex ?? 0)) this.local(b.namedChildren[0], "");
        for (const c of arm.namedChildren) if (c.id !== body?.id) this.expr(c, node.id);
        this.block(body, node.id);
      });
    }
  }
}

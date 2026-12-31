// The class of a GDScript VALUE, read from the types the source writes and
// from nothing else (h037, stage B). names.mjs writes a value's type down where
// it stands; this reads it across the project's files.
//
//   Lamp · Array[Lamp] · Dictionary[K, Lamp]   a type as written
//   =head.member.f()[]                         the type of an expression:
//     head    self, a member, a class, an autoload, or `(type)` for a local
//     .m      a member's written type       .f()  the return type f declares
//     []      an element                    {}    what a `for` over it gives
//
// A step whose type nobody wrote ends it: null, and the call stays a gap.
//
// `exact` marks a value whose class is known, not only its type: `Lamp.new()`
// used on the spot, an autoload. A variable typed Lamp may hold a script that
// extends Lamp, so for it an overridden function has no single answer.

import { plainType } from "./project.mjs";
import { VALUE_TYPES } from "./tables.mjs";

const MAX_DEPTH = 12;

/** `K, Array[V]` → ["K", "Array[V]"]. */
function splitTop(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "[") depth++;
    else if (s[i] === "]") depth--;
    else if (s[i] === "," && !depth) return [s.slice(0, i).trim(), s.slice(i + 1).trim()];
  }
  return [s.trim()];
}

export class TypeReader {
  constructor(project) { this.g = project; }

  /** A type as written, or `=expression`, in the scope of class `at` → {cls, exact?},
   *  {engine: name | null}, {list | dict, at}, {classRef}, {ambiguous}, or null. */
  read(text, at, depth = 0) {
    if (!text || depth > MAX_DEPTH) return null;
    if (text[0] === "=") return this.expression(text.slice(1), at, depth + 1);
    const generic = /^(Array|Dictionary)\[(.+)\]$/.exec(text);
    if (generic) {
      const inner = splitTop(generic[2]);
      return generic[1] === "Array" ? { list: inner[0], at } : { dict: inner, at };
    }
    const name = plainType(text);
    if (!name || name === "void" || name === "Variant") return null;
    if (VALUE_TYPES.has(name)) return { engine: name };
    const r = this.g.name(name, at);
    if (r?.ambiguous) return r;
    if (r?.cls) return { cls: r.cls };
    return r?.engine ? { engine: name } : null;
  }

  expression(s, at, depth) {
    let i = 0;
    let v;
    if (s[0] === "(") {
      let open = 0;
      do { if (s[i] === "(") open++; else if (s[i] === ")") open--; i++; } while (open && i < s.length);
      v = this.read(s.slice(1, i - 1), at, depth);
      if (v?.exact) v = { cls: v.cls }; // a variable: its type, not what it holds now
    } else {
      const head = /^\w+/.exec(s)?.[0];
      if (!head) return null;
      i = head.length;
      if (s.startsWith("()", i)) { i += 2; v = this.called(at, head, depth) ?? (/^[A-Z]/.test(head) ? { engine: head } : null); }
      else v = head === "self" ? { cls: at } : this.named(head, at, depth);
    }
    while (v && i < s.length) {
      if (s.startsWith("[]", i)) { v = this.element(v, "[]", depth); i += 2; continue; }
      if (s.startsWith("{}", i)) { v = this.element(v, "{}", depth); i += 2; continue; }
      const m = /^\.(\w+)(\(\))?/.exec(s.slice(i));
      if (!m) return null;
      v = m[2] ? this.method(v, m[1], depth) : this.member(v, m[1], depth);
      i += m[0].length;
    }
    return v ?? null;
  }

  /** A bare name used as a value in class `at`. */
  named(name, at, depth) {
    // a constant that names a scene holds the PackedScene, not the script on it
    const con = this.g.chain(at).classes.map((k) => this.g.own(k).imports.get(name)).find(Boolean);
    if (con?.module.endsWith(".tscn")) return { engine: "PackedScene" };
    return this.found(this.g.name(name, at), name, depth);
  }

  found(r, name, depth) {
    if (!r) return null;
    if (r.cls) return { classRef: r.cls };
    if (r.instance) return { cls: r.instance, exact: true };
    if (r.variable) return this.variable(r, depth);
    if (r.ambiguous) return r;
    return r.engine && /^[A-Z][a-z]/.test(name) ? { engineClass: name } : null;
  }

  variable({ variable: v, holder }, depth) {
    const t = this.read(v.annotation ?? v.inferredType, holder, depth + 1);
    return t?.exact ? { cls: t.cls } : t;
  }

  member(v, name, depth) {
    const cls = v.cls ?? v.classRef;
    return cls ? this.found(this.g.memberType(name, cls), name, depth) : null;
  }

  /** The value `v.name()` gives. */
  method(v, name, depth) {
    if (name === "new") return v.classRef ? { cls: v.classRef, exact: true } : v.engineClass ? { engine: v.engineClass } : null;
    const cls = v.cls ?? v.classRef;
    return cls ? this.called(cls, name, depth) : null;
  }

  /** What a function of class `cls` says it returns. */
  called(cls, name, depth) {
    const hit = this.g.method(cls, name);
    const t = hit.node?.returns ? this.read(hit.node.returns, hit.cls, depth + 1) : null;
    return t?.exact ? { cls: t.cls } : t;
  }

  element(v, how, depth) {
    if (v.list) return this.read(v.list, v.at, depth + 1);
    if (v.dict) return this.read(v.dict[how === "{}" ? 0 : 1], v.at, depth + 1);
    return null;
  }
}

// KEY PATHS ON PARSED DATA (2026-10-30, a field review's §8 D), the JS/TS half
// of scripts/key_paths.py. Member access is everywhere in JavaScript, so only
// a name bound from a PARSE is followed: `const rec = JSON.parse(…)`,
// `yaml.parse(…)` / `YAML.parse`, `TOML.parse`, `await res.json()`. In the
// function that binds it (or the module), the accesses ride the IR root as
// `keyAccess: [{name, path, op, line}]`:
//
//   read   rec.title · rec["title"] · rec.employer.ref · rec.items[0].sku (an
//          index that is not a literal string is `[]`) · const { title,
//          employer: { ref } } = rec
//   write  rec.status = v · rec.count += 1 · delete rec.old · rec.tags.push(v)
//
// A method called on a path (`rec.items.map(…)`) reads the path, not the
// method. Walked once over the tree-sitter tree; nothing resolved.

const MAX_ACCESSES = 2000;
const PARSE = /^(?:JSON|YAML|yaml|TOML|toml)\.parse$|\.json$/;
const MUTATORS = new Set(["push", "pop", "shift", "unshift", "splice", "sort", "reverse", "set", "add", "delete", "clear", "fill"]);
const FN = new Set(["function_declaration", "function_expression", "arrow_function", "method_definition", "generator_function_declaration", "generator_function"]);

const unwrap = (n) => { let c = n; while (c && (c.type === "await_expression" || c.type === "parenthesized_expression" || c.type === "as_expression" || c.type === "non_null_expression")) c = c.namedChildren[0]; return c; };
const strVal = (n) => (n?.type === "string" ? n.namedChildren.find((c) => c.type === "string_fragment")?.text ?? "" : null);
const scopeOf = (n) => { for (let p = n.parent; p; p = p.parent) if (FN.has(p.type)) return p; return null; };
const sameNode = (a, b) => (!a && !b) || (!!a && !!b && a.startIndex === b.startIndex && a.endIndex === b.endIndex);
const within = (n, scope) => !scope || (n.startIndex >= scope.startIndex && n.endIndex <= scope.endIndex);

/** The names bound from a parse, each with the scope that binds it. */
function parsedNames(root) {
  const out = [];
  const go = (n) => {
    if (n.type === "variable_declarator") {
      const name = n.childForFieldName("name"), value = unwrap(n.childForFieldName("value"));
      if (name?.type === "identifier" && value?.type === "call_expression" && PARSE.test(value.childForFieldName("function")?.text ?? "")) {
        out.push({ name: name.text, scope: scopeOf(n), from: n.endIndex });
      }
    }
    for (const c of n.namedChildren) go(c);
  };
  go(root);
  return out;
}

/** (root name, keys) of a member / subscript chain, or null. */
function chain(n) {
  const keys = [];
  let cur = n;
  for (;;) {
    if (cur.type === "member_expression") {
      const p = cur.childForFieldName("property");
      if (!p) return null;
      keys.push(p.text);
      cur = cur.childForFieldName("object");
    } else if (cur.type === "subscript_expression") {
      const s = strVal(cur.childForFieldName("index"));
      keys.push(s ?? "[]");
      cur = cur.childForFieldName("object");
    } else if (cur.type === "non_null_expression" || cur.type === "parenthesized_expression") cur = cur.namedChildren[0];
    else break;
  }
  return cur?.type === "identifier" && keys.length ? { name: cur.text, keys: keys.reverse() } : null;
}

const isChain = (n) => n?.type === "member_expression" || n?.type === "subscript_expression";

export function collectKeyAccess(root) {
  const bound = parsedNames(root);
  if (!bound.length) return [];
  const out = [], seen = new Set();
  const add = (name, keys, op, n) => {
    if (out.length >= MAX_ACCESSES || !keys.length || (keys.length === 1 && keys[0] === "[]")) return;
    const path = keys.join(".").replace(/\.\[\]/g, "[]");
    const line = n.startPosition.row + 1;
    const k = `${name}|${path}|${op}|${line}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ name, path, op, line });
  };
  const owner = (name, n) => bound.find((b) => b.name === name && within(n, b.scope) && n.startIndex >= b.from);
  const go = (n) => {
    // the outermost chain only: `rec.a` inside `rec.a.b` is not a read of its own
    if (isChain(n) && !(isChain(n.parent) && sameNode(n.parent.childForFieldName("object"), n))) {
      const c = chain(n);
      if (c && owner(c.name, n)) {
        let keys = c.keys, op = "read";
        const p = n.parent;
        // a call on the chain: the last key is the method, the rest is read (or written by a mutator)
        if (p?.type === "call_expression" && sameNode(p.childForFieldName("function"), n)) {
          const meth = keys[keys.length - 1];
          keys = keys.slice(0, -1);
          if (MUTATORS.has(meth)) op = "write";
        } else if ((p?.type === "assignment_expression" || p?.type === "augmented_assignment_expression") && sameNode(p.childForFieldName("left"), n)) op = "write";
        else if (p?.type === "unary_expression" && p.text.startsWith("delete")) op = "write";
        add(c.name, keys, op, n);
      }
    }
    // const { a, b: { c } } = rec
    if (n.type === "variable_declarator" && n.childForFieldName("name")?.type === "object_pattern") {
      const v = unwrap(n.childForFieldName("value"));
      const c = v?.type === "identifier" ? { name: v.text, keys: [] } : isChain(v) ? chain(v) : null;
      if (c && owner(c.name, n)) {
        const walkPattern = (pat, prefix) => {
          for (const prop of pat.namedChildren) {
            if (prop.type === "shorthand_property_identifier_pattern") add(c.name, [...prefix, prop.text], "read", prop);
            else if (prop.type === "pair_pattern") {
              const key = prop.childForFieldName("key"), val = prop.childForFieldName("value");
              const k = strVal(key) ?? key?.text;
              if (!k) continue;
              if (val?.type === "object_pattern") walkPattern(val, [...prefix, k]);
              else add(c.name, [...prefix, k], "read", prop);
            } else if (prop.type === "object_assignment_pattern") {
              const left = prop.childForFieldName("left");
              if (left) add(c.name, [...prefix, left.text], "read", prop);
            }
          }
        };
        walkPattern(n.childForFieldName("name"), c.keys);
      }
    }
    for (const ch of n.namedChildren) go(ch);
  };
  go(root);
  return out;
}

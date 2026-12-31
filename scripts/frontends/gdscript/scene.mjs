// A Godot scene (.tscn) and project.godot, read line by line: both are INI-like
// text the engine writes, `[section key="value" …]` then `key = value` lines.
// Only what refers to code is kept.
//
//   scene    each script and each scene it instances → import_from; the script
//            on the ROOT node is `rootScript`, what the engine runs first
//   project  the main scene and every autoload → import_from; each autoload is
//            also a function_def, the object the engine makes at start, so a
//            thread can begin there
//
// The linker adds the engine's calls into the attached scripts.

const attr = (header, name) => new RegExp(`\\b${name}=(?:"([^"]*)"|(\\w+))`).exec(header)?.slice(1).find((x) => x !== undefined) ?? null;
const at = (line, text) => ({ line, endLine: line, col: 0, endCol: text.length });

function maker() {
  const nodes = [];
  const seen = new Map();
  const id = (base) => { const k = seen.get(base) ?? 0; seen.set(base, k + 1); return `module/${k ? `${base}@${k}` : base}`; };
  const add = (node) => { nodes.push(node); return node; };
  const load = (path, name, line, text, extra = {}) => add({
    id: id(`${name.replace(/[^\w.-]+/g, "_")}.import_from`), type: "import_from", parentId: null, ...at(line, text), module: path, names: [name], ...extra,
  });
  return { nodes, id, add, load };
}

/** Header lines, joined when a value runs over several (an array of points). */
function* headers(source) {
  const lines = source.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) yield [i + 1, lines[i]];
}

export function readScene(source) {
  const m = maker();
  const resources = new Map(); // id → {type, path}
  const scripts = [];
  let nodeIndex = -1;
  let inNode = false;
  let rootScript = null;
  for (const [no, line] of headers(source)) {
    if (line.startsWith("[")) {
      const kind = /^\[(\w+)/.exec(line)?.[1];
      inNode = kind === "node";
      if (kind === "ext_resource") {
        const r = { type: attr(line, "type"), path: attr(line, "path"), line: no, text: line };
        const rid = attr(line, "id");
        if (rid && r.path) resources.set(rid, r);
        if (r.path && (r.type === "Script" || r.type === "PackedScene") && /\.(gd|tscn)$/.test(r.path)) {
          m.load(r.path, r.path.split("/").pop().replace(/\.\w+$/, ""), no, line);
        }
      }
      if (inNode) nodeIndex += 1;
      continue;
    }
    const s = inNode && /^script\s*=\s*ExtResource\(\s*"?([^")\s]+)"?\s*\)/.exec(line);
    const res = s && resources.get(s[1]);
    if (res?.type === "Script") {
      scripts.push({ path: res.path, line: no });
      if (nodeIndex === 0) rootScript = res.path;
    }
  }
  return { nodes: m.nodes, scene: { scripts, ...(rootScript ? { rootScript } : {}) } };
}

export function readProject(source) {
  const m = maker();
  let section = "";
  let mainScene = null;
  const autoloads = [];
  for (const [no, line] of headers(source)) {
    const head = /^\[([^\]]+)\]/.exec(line);
    if (head) { section = head[1]; continue; }
    const kv = /^([\w/.-]+)\s*=\s*"(\*?)(res:\/\/[^"]+)"/.exec(line);
    if (!kv) continue;
    if (section === "application" && kv[1] === "run/main_scene") {
      mainScene = kv[3];
      m.load(kv[3], "main_scene", no, line);
    } else if (section === "autoload") {
      m.load(kv[3], kv[1], no, line);
      // `*` = a global by its name; without it the node exists but has no name in code
      const node = m.add({
        id: m.id(`${kv[1]}.fn`), type: "function_def", parentId: null, ...at(no, line), name: kv[1], params: [],
        docstring: `autoload: the engine makes ${kv[3]} when the game starts`, isAsync: false,
      });
      autoloads.push({ name: kv[1], path: kv[3], global: kv[2] === "*", line: no, node: node.id });
    }
  }
  return { nodes: m.nodes, godot: { ...(mainScene ? { mainScene } : {}), autoloads } };
}

// WHERE TO TAKE THE VIEWER (2026-10-26, /vibegraph-control). One grammar for
// a deep link into the viewer, shared by the page (useGoLinks.ts), the
// server's navigate route, the MCP `vibegraph_show` tool, the CLI `show`, and
// the Claude Code pane (which keeps a byte-identical copy: a mod cannot import
// a file outside its own folder). No imports, so it runs anywhere.
//
//   a spec (what a person or Claude types)   the hash (what a URL carries)
//   thread:<entry point id>                  #go=thread&id=<id>
//   sheet:<panel>   or the panel alone       #go=sheet&id=<panel>
//   map | map:<lens> | map:<lens>:<box>      #go=map&lens=<lens>&box=<box>
//   box:<map box id>                         #go=map&box=<box>
//   stage:<roadmap stage id>                 #go=stage&id=<id>   (2026-10-27: its boxes lit on the map)
//   rule:<constraint id>                     #go=rule&id=<id>
//   brief                                    #go=brief
//   file:<project-relative path>             #go=file&path=<path>
//
// A lens name holds no colon, so `map:flows:tool:fetch` is lens `flows`, box
// `tool:fetch`; an id is everything after its first colon.

export const GO_SHEETS = ["explain", "inbox", "plan", "rules", "stack", "agents", "direction", "models", "board"] as const;
export type GoSheet = typeof GO_SHEETS[number];
/** the six the map draws in every build, then the GUI-only ones */
export const GO_LENSES = ["birdseye", "overview", "tools", "flows", "payloads", "trust", "config", "journeys", "resources", "decisions", "data"] as const;
export type GoLens = typeof GO_LENSES[number];

export type GoTarget =
  | { go: "thread"; id: string }
  | { go: "sheet"; id: GoSheet }
  | { go: "map"; lens?: GoLens; box?: string }
  | { go: "stage"; id: string }
  | { go: "rule"; id: string }
  | { go: "brief" }
  | { go: "file"; path: string };

const MAX_ID = 512;
// eslint-disable-next-line no-control-regex
const okId = (s: unknown): s is string => typeof s === "string" && s.length > 0 && s.length <= MAX_ID && !/[\u0000-\u001f\u007f]/.test(s);
const isSheet = (s: unknown): s is GoSheet => (GO_SHEETS as readonly unknown[]).includes(s);
const isLens = (s: unknown): s is GoLens => (GO_LENSES as readonly unknown[]).includes(s);
type Parsed = { target: GoTarget } | { error: string };

/** A target from JSON (a WS message, an HTTP body, a tool's input), checked field by field. */
export function validateGoTarget(x: unknown): Parsed {
  if (!x || typeof x !== "object" || Array.isArray(x)) return { error: "a target is an object with `go`" };
  const t = x as Record<string, unknown>;
  switch (t.go) {
    case "thread": case "rule": case "stage": return okId(t.id) ? { target: { go: t.go, id: t.id } } : { error: `${t.go} needs an id (1 to ${MAX_ID} characters, no control characters)` };
    case "sheet": return isSheet(t.id) ? { target: { go: "sheet", id: t.id } } : { error: `a sheet is one of ${GO_SHEETS.join(", ")}` };
    case "map": {
      if (t.lens !== undefined && !isLens(t.lens)) return { error: `a lens is one of ${GO_LENSES.join(", ")}` };
      if (t.box !== undefined && !okId(t.box)) return { error: "a box is a map box id" };
      return { target: { go: "map", ...(t.lens ? { lens: t.lens as GoLens } : {}), ...(t.box ? { box: t.box as string } : {}) } };
    }
    case "brief": return { target: { go: "brief" } };
    case "file": return okId(t.path) && !t.path.split("/").includes("..") ? { target: { go: "file", path: t.path } } : { error: "a file is a project-relative path" };
    default: return { error: "go is one of thread, sheet, map, stage, rule, brief, file" };
  }
}

/** A target from what a person or Claude types (the spec column above). */
export function parseGoSpec(spec: string): Parsed {
  const s = String(spec ?? "").trim();
  const at = s.indexOf(":");
  const head = at < 0 ? s : s.slice(0, at);
  const rest = at < 0 ? "" : s.slice(at + 1);
  if (isSheet(s)) return { target: { go: "sheet", id: s } };
  switch (head) {
    case "thread": return validateGoTarget({ go: "thread", id: rest });
    case "rule": return validateGoTarget({ go: "rule", id: rest });
    case "stage": return validateGoTarget({ go: "stage", id: rest });
    case "sheet": return validateGoTarget({ go: "sheet", id: rest });
    case "brief": return rest ? { error: "brief takes nothing after it" } : { target: { go: "brief" } };
    case "file": return validateGoTarget({ go: "file", path: rest });
    case "box": return rest ? validateGoTarget({ go: "map", box: rest }) : { error: "box needs a map box id" };
    case "map": {
      if (!rest) return { target: { go: "map" } };
      const c = rest.indexOf(":");
      const lens = c < 0 ? rest : rest.slice(0, c);
      const box = c < 0 ? undefined : rest.slice(c + 1);
      return validateGoTarget({ go: "map", lens, ...(box ? { box } : {}) });
    }
    default: return { error: `not a place in the viewer: ${s.slice(0, 80)} (thread:<id>, ${GO_SHEETS.slice(0, 3).join(", ")}…, map[:<lens>[:<box>]], box:<id>, stage:<id>, rule:<id>, brief, file:<path>)` };
  }
}

/** The spec for a target (parseGoSpec's inverse). */
export function goSpec(t: GoTarget): string {
  switch (t.go) {
    case "thread": return `thread:${t.id}`;
    case "sheet": return t.id;
    case "map": return t.box && !t.lens ? `box:${t.box}` : ["map", t.lens, t.lens ? t.box : undefined].filter(Boolean).join(":");
    case "rule": return `rule:${t.id}`;
    case "stage": return `stage:${t.id}`;
    case "brief": return "brief";
    case "file": return `file:${t.path}`;
  }
}

/** The URL fragment for a target, `#go=…`. */
export function goHash(t: GoTarget): string {
  const p: Array<[string, string]> = [["go", t.go]];
  if (t.go === "thread" || t.go === "rule" || t.go === "sheet" || t.go === "stage") p.push(["id", t.id]);
  if (t.go === "map") { if (t.lens) p.push(["lens", t.lens]); if (t.box) p.push(["box", t.box]); }
  if (t.go === "file") p.push(["path", t.path]);
  return `#${p.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

/** A target from a URL fragment, or null when it holds none. An editor that
 *  re-encodes the fragment (`%3D` for `=`) is read through one more decode. */
export function parseGoHash(hash: string): GoTarget | null {
  let h = String(hash ?? "").replace(/^#/, "");
  if (!h.includes("=") && /%3D/i.test(h)) { try { h = decodeURIComponent(h); } catch { return null; } }
  if (!h.startsWith("go=")) return null;
  const fields: Record<string, string> = {};
  for (const part of h.split("&")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    try { fields[part.slice(0, eq)] = decodeURIComponent(part.slice(eq + 1)); } catch { return null; }
  }
  const r = validateGoTarget({ go: fields.go, ...(fields.id !== undefined ? { id: fields.id } : {}), ...(fields.lens !== undefined ? { lens: fields.lens } : {}), ...(fields.box !== undefined ? { box: fields.box } : {}), ...(fields.path !== undefined ? { path: fields.path } : {}) });
  return "target" in r ? r.target : null;
}

/** One line for a person: what the viewer will show. */
export function goWords(t: GoTarget): string {
  switch (t.go) {
    case "thread": return `the thread ${t.id}`;
    case "sheet": return `the ${t.id} panel`;
    case "map": return `the map${t.lens ? ` (${t.lens} lens)` : ""}${t.box ? `, on ${t.box}` : ""}`;
    case "rule": return `rule ${t.id}`;
    case "stage": return `roadmap stage ${t.id} on the map`;
    case "brief": return "the Brief";
    case "file": return t.path;
  }
}

// `vibegraph-knowledge show <target>` (2026-10-26, /vibegraph-control): take
// the viewer to a place (src/shared/go_target.ts): every open tab moves
// (POST /vg-navigate); with none open, `--open` opens the browser on the deep
// link. `--ensure` starts the viewer first when none serves this project
// (view_ensure.mjs). The Claude Code pane runs it with a person's press; it
// moves a view and decides nothing. Zero tokens.
import { parseArgs } from "node:util";
import { resolve } from "node:path";
import { cliPath } from "./winpath.mjs";
import { GO_LENSES, GO_SHEETS, goHash, goSpec, goWords, parseGoSpec } from "../../src/shared/go_target.ts";
import { ensureViewer, findViewer } from "./view_ensure.mjs";
import { openBrowser } from "./view.mjs";

export const SHOW_USAGE = `show <target> [<root>] [--ensure] [--open] [--json]
                                  take the viewer to a place: thread:<entry point id>, explain, inbox, plan, rules, stack,
                                  agents, direction, models, board, map[:<lens>[:<box id>]], box:<id>, stage:<id>,
                                  rule:<id>, brief, file:<path>. Every open tab moves; with none open, --open opens the browser
                                  on the deep link; --ensure starts the viewer first if none serves this project
      show --list threads|sheets|lenses [<root>] [--json]   the places there are`;

async function post(url, target) {
  try {
    const res = await fetch(`${url}/vg-navigate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target }) });
    const text = await res.text();
    try { return { status: res.status, body: JSON.parse(text) }; }
    catch { return { status: res.status, body: { error: res.status === 404 ? "this viewer predates `show`: restart it (`view --stop`, then `view --ensure`)" : `the viewer answered ${res.status}` } }; }
  } catch (e) { return { status: 0, body: { error: `the viewer did not answer: ${e.message}` } }; }
}

async function listing(what, abs) {
  if (what === "sheets") return [...GO_SHEETS];
  if (what === "lenses") return [...GO_LENSES];
  if (what !== "threads") return null;
  const { loadEnvelope } = await import("../quality_check.mjs");
  const { pipelineHere } = await import("./pipeline.mjs");
  const { envelope } = loadEnvelope(abs, null, pipelineHere(abs), { cache: true });
  return (envelope.entryPoints ?? []).map((e) => ({ id: e.id, label: e.label ?? e.id, kind: e.kind ?? null }));
}

/** @returns {Promise<{ exitCode: number, text: string }>} */
export async function runShow(args, { loc }) {
  let parsed;
  try { parsed = parseArgs({ args, allowPositionals: true, options: { ensure: { type: "boolean" }, open: { type: "boolean" }, json: { type: "boolean" }, list: { type: "string" }, port: { type: "string" } } }); }
  catch (e) { return { exitCode: 2, text: `${e.message}\n\nusage: vibegraph-knowledge ${SHOW_USAGE}\n` }; }
  const json = !!parsed.values.json;
  const say = (obj, line, exitCode = 0) => ({ exitCode, text: `${json ? JSON.stringify(obj, null, 2) : line}\n` });
  if (parsed.values.list !== undefined) {
    const abs = resolve(cliPath(parsed.positionals[0] ?? "."));
    const items = await listing(parsed.values.list, abs);
    if (!items) return say({ error: "--list takes threads, sheets or lenses" }, "--list takes threads, sheets or lenses", 2);
    return say({ [parsed.values.list]: items }, items.map((x) => (typeof x === "string" ? x : `${x.id}  ${x.label}`)).join("\n"));
  }
  const [spec, root] = parsed.positionals;
  if (!spec) return { exitCode: 2, text: `usage: vibegraph-knowledge ${SHOW_USAGE}\n` };
  const p = parseGoSpec(spec);
  if ("error" in p) return say({ error: p.error }, `refused: ${p.error}`, 2);
  const abs = resolve(cliPath(root ?? "."));
  let viewer = null, started = false;
  if (parsed.values.ensure) {
    const r = await ensureViewer({ loc, target: abs, port: parsed.values.port });
    if (!r.ok) return say({ error: r.error }, r.error, r.exitCode);
    viewer = r.info; started = r.info.started;
  } else viewer = await findViewer(abs);
  if (!viewer) return say({ target: goSpec(p.target), words: goWords(p.target), delivered: 0, url: null, deepLink: null, error: "no viewer serves this project: `view --ensure` starts one (or pass --ensure)" }, "no viewer serves this project: `vibegraph-knowledge view --ensure` starts one (or pass --ensure)", 1);
  const r = await post(viewer.url, p.target);
  if (r.status !== 200) {
    const near = Array.isArray(r.body.near) && r.body.near.length ? ` Did you mean: ${r.body.near.join(", ")}?` : "";
    return say({ target: goSpec(p.target), url: viewer.url, error: r.body.error, near: r.body.near ?? [] }, `${r.body.error}.${near}`, 1);
  }
  const deepLink = r.body.deepLink ?? `${viewer.url}/${goHash(p.target)}`;
  const delivered = Number(r.body.delivered ?? 0);
  const opened = !delivered && parsed.values.open ? openBrowser(deepLink) : false;
  const line = delivered ? `showing ${goWords(p.target)} in ${delivered} open tab${delivered === 1 ? "" : "s"} (${viewer.url})`
    : opened ? `opened ${deepLink}` : `no viewer tab is open: ${deepLink}`;
  return say({ target: goSpec(p.target), words: goWords(p.target), url: viewer.url, deepLink, delivered, opened, started }, line);
}

// The map as one SVG for the Claude Code pane (2026-10-26, /vibegraph-control):
// drawn from the same layout the GUI map and architecture.html use, byte-stable,
// self-contained (no script, no external reference, no stylesheet it does not
// carry), escaped, and within the pane's limit by giving up edge labels, then
// the lens, then the picture, in that order and saying so. The CLI's --svg
// writes nothing; `brief --contract` prints the contract alone.
//
//   npm run test:arch-svg            (VG_REGEN=1 rewrites the snapshot)
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { archLensData } from "../src/server/arch_html.ts";
import { renderArchSvg } from "../src/server/arch_svg.ts";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const SNAP = "test/fixtures/arch_svg/views_demo.overview.svg";
let tmp, root, model, env;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-svg-"));
  root = join(tmp, "p");
  cpSync("test/fixtures/system/views_demo", root, { recursive: true });
  env = buildPolyglotEnvelope(root, { skipSystem: true }).envelope;
  model = archModelForEnvelope(env, buildStackIndex(env, root), buildCrossingIndex(env), root, undefined, { applyStore: false });
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test("drawn from the shared layout, byte-stable, self-contained", () => {
  const a = renderArchSvg(model, "overview");
  assert.equal(renderArchSvg(model, "overview").svg, a.svg, "the same bytes every time");
  assert.ok(a.svg.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\""));
  assert.equal(a.boxes, archLensData(model, "overview").nodes.filter((n) => !n.g).length);
  assert.ok(a.boxes > 0 && a.edges > 0, "views_demo draws boxes and edges");
  for (const banned of ["<script", "foreignObject", "var(", "href=", "xlink"]) assert.ok(!a.svg.includes(banned), banned);
  assert.equal((a.svg.match(/<g[ >]/g) ?? []).length, (a.svg.match(/<\/g>/g) ?? []).length, "every group closed");
  assert.match(a.alt, /^Architecture map, overview lens: \d+ boxes, \d+ edges/);
  assert.match(a.summaryMd, /^\*\*overview lens: \d+ boxes, \d+ edges\*\*/);
  if (process.env.VG_REGEN) { mkdirSync("test/fixtures/arch_svg", { recursive: true }); writeFileSync(SNAP, a.svg); }
  assert.ok(existsSync(SNAP), "snapshot missing: run with VG_REGEN=1");
  assert.equal(a.svg, readFileSync(SNAP, "utf-8"), "drift from the snapshot: regenerate with VG_REGEN=1 only if the change is meant");
});

test("labels are escaped", () => {
  const m = structuredClone(model);
  const n = m.nodes.find((x) => x.kind === "cluster");
  n.label = `<b>&"x"</b>`;
  const s = renderArchSvg(m, "overview").svg;
  assert.ok(s.includes("&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;"));
  assert.ok(!s.includes("<b>"));
});

test("over the limit: edge labels go, then the lens, then the picture, each said", () => {
  const full = renderArchSvg(model, "flows");
  const bare = renderArchSvg(model, "flows", { maxChars: full.chars - 1 });
  if (bare.lens === "flows" && bare.svg) {
    assert.match(bare.note, /edge labels left out/);
    assert.ok(bare.chars < full.chars);
  }
  const bird = renderArchSvg(model, "birdseye");
  const smaller = renderArchSvg(model, "flows", { maxChars: Math.max(bird.chars, Math.min(bare.chars, full.chars) - 1) });
  assert.ok(smaller.svg, "something fits");
  const none = renderArchSvg(model, "flows", { maxChars: 50 });
  assert.equal(none.svg, null);
  assert.match(none.note, /too large to draw in the pane/);
  assert.match(none.summaryMd, /boxes/);
});

test("the CLI's --svg writes nothing; brief --contract prints the contract alone", () => {
  const cli = (args) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "scripts/cli/main.mjs", ...args], { encoding: "utf-8", timeout: 120000, env: { ...process.env, VG_CACHE_DIR: join(tmp, "cache") } });
  const r = cli(["architecture", root, "--svg", "overview", "--json"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.lens, "overview");
  assert.ok(j.svg.startsWith("<svg"));
  assert.ok(!existsSync(join(root, ".vibegraph", "architecture-map")), "nothing written into the project");
  assert.equal(cli(["architecture", root, "--svg", "sideways"]).status, 2);
  const id = env.threads.find((t) => t.entryPointId)?.entryPointId;
  const contract = cli(["brief", id, root, "--contract"]);
  const full = cli(["brief", id, root]);
  assert.equal(contract.status, 0, contract.stdout + contract.stderr);
  assert.ok(contract.stdout.trim().length > 0);
  assert.ok(contract.stdout.length < full.stdout.length, "the contract alone is shorter than the brief");
  assert.ok(full.stdout.includes(contract.stdout.trim().split("\n")[0]), "and it is the brief's own contract");
});

// THE EDGE GRAMMAR (PLAN-M-EXPLAIN E4): each map edge carries four channels
// (status, protection, interaction, checks), each a value with its kind and
// evidence, read from the IR only. A mark with no evidence is not drawn; an
// unknown protection is "unknown", never a single line.

import "./helpers/private_tmp.mjs";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { archModelForEnvelope } from "../src/server/arch_envelope.ts";
import { edgeChannels } from "../src/server/edge_channels.ts";
import { legendMarks, marksOf, channelLines, CHANNELS } from "../src/shared/edge_grammar.ts";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "fixtures/explain/explain_demo");
let model;
before(() => {
  const env = buildPolyglotEnvelope(FIXTURE, { skipSystem: true }).envelope;
  model = archModelForEnvelope(env, buildStackIndex(env, FIXTURE), buildCrossingIndex(env), FIXTURE, undefined, { applyStore: false });
});
const edge = (from, to) => model.edges.find((e) => e.from.includes(from) && e.to.includes(to));

test("the browser worker's model call: built, TLS, a call it opens, a credential sent, the reply forced through a tool", () => {
  const e = edge("api-worker", "tool:fetch");
  assert.ok(e?.channels, model.edges.map((x) => `${x.from} -> ${x.to}`).join("\n"));
  const c = e.channels;
  assert.deepEqual([c.status.value, c.status.kind], ["built", "DERIVED"]);
  assert.equal(c.protection.value, "tls");
  assert.match(c.protection.evidence, /https:\/\/api\.openai\.com at web\/worker\.js:\d+/);
  assert.equal(c.interaction.value, "call");
  assert.equal(c.interaction.opener, e.from);
  assert.deepEqual(c.checks.map((k) => k.value), ["auth", "schema"]);
  assert.match(c.checks[1].evidence, /set_map_filters/);
});

// A call to loopback crosses no network: it was drawn "none" (a single line)
// and counted with the rest; now it carries no protection mark and the
// interaction says it stays on this machine.
test("a loopback http call crosses no network: no protection mark, and it says this machine only", () => {
  const c = edge("library", "tool:urllib").channels;
  assert.equal(c.protection, undefined);
  assert.match(c.interaction.evidence, /loopback .*this machine only, no network crossed/);
});

test("GitHub Actions runs the scripts on its schedule: a command, with the cron in words; no protection where no network is crossed", () => {
  const c = edge("ci", "cluster:scripts").channels;
  assert.equal(c.interaction.value, "command");
  assert.equal(c.interaction.schedule, "every 15 minutes, at :07, :22, :37 and :52 (UTC)");
  assert.equal(c.protection, undefined, "running a script crosses no network: no protection mark");
  const cron = edge("scripts", "tool:crontab").channels;
  assert.equal(cron.interaction.value, "command", "crontab is a shell command word, not a call");
});

// the same call site, its URL changed or taken away, through edgeChannels itself
const site = (args, extra = {}) => {
  const nodes = [{ id: "module/f.fn/r.assign", type: "assignment", name: "r", line: 3, callTarget: "requests.get", args, ...extra }];
  return { nodes, ctx: { nodeAt: (_f, id) => nodes.find((n) => n.id === id) ?? null, fileNodes: () => nodes, toolRole: "http-client" } };
};
const ch = (args, extra) => {
  const { ctx } = site(args, extra);
  return edgeChannels({ kind: "uses", protocol: "HTTP", from: "a", to: "tool:requests" }, [{ file: "a.py", nodeId: "module/f.fn/r.assign" }], ctx);
};

test("the protection follows the URL the code names: https is TLS, http is none, no URL is unknown (never a single line)", () => {
  assert.equal(ch(['"https://x.example/v1"']).protection.value, "tls");
  assert.equal(ch(['"http://x.example/v1"']).protection.value, "none");
  const u = ch(["url"]).protection;
  assert.equal(u.value, "unknown");
  assert.match(u.evidence, /no URL is read/);
  assert.equal(ch(['"https://x.example"'], { kwargs: [{ name: "cert", value: "pair" }] }).protection.value, "mtls");
});

test("an edge is TLS only when every call site says so; two sites that disagree are mixed", () => {
  const nodes = [
    { id: "module/f.fn/a.assign", type: "assignment", name: "a", line: 3, callTarget: "requests.get", args: ['"https://x.example"'] },
    { id: "module/g.fn/b.assign", type: "assignment", name: "b", line: 7, callTarget: "requests.get", args: ["url"] },
    { id: "module/h.fn/c.assign", type: "assignment", name: "c", line: 9, callTarget: "requests.get", args: ['"http://y.example"'] },
  ];
  const ctx = { nodeAt: (_f, id) => nodes.find((n) => n.id === id) ?? null, fileNodes: () => nodes, toolRole: "http-client" };
  const e = { kind: "uses", protocol: "HTTP", from: "a", to: "tool:requests" };
  const two = edgeChannels(e, [{ file: "a.py", nodeId: nodes[0].id }, { file: "a.py", nodeId: nodes[1].id }], ctx).protection;
  assert.equal(two.value, "unknown");
  assert.match(two.evidence, /1 of 2 call sites read encrypted/);
  const mixed = edgeChannels(e, [{ file: "a.py", nodeId: nodes[0].id }, { file: "a.py", nodeId: nodes[2].id }], ctx).protection;
  assert.equal(mixed.value, "mixed");
});

test("the legend lists only the marks in use, and a channel switched off takes its marks with it", () => {
  const all = legendMarks(model.edges).map((m) => m.id);
  assert.ok(all.includes("protection:tls") && all.includes("interaction:schedule") && all.includes("checks:schema"));
  assert.ok(!all.includes("status:planned"), "nothing planned is drawn, so the legend does not say it");
  assert.ok(!all.includes("protection:mtls"));
  const noChecks = legendMarks(model.edges, new Set(CHANNELS.filter((c) => c !== "checks"))).map((m) => m.id);
  assert.ok(!noChecks.some((id) => id.startsWith("checks:")));
  assert.deepEqual(marksOf(undefined), []);
  const lines = channelLines(edge("api-worker", "tool:fetch").channels);
  assert.ok(lines.every((l) => /DERIVED|STATED|PLANNED|OBSERVED/.test(l)), "every line says its kind");
});

// ── the drawing (edge_marks.ts): one function for the GUI, the HTML and the SVG ──
import { readFileSync } from "node:fs";
import { edgeMarks, ICONS, markSwatch } from "../src/shared/edge_marks.ts";
import { withTrustAlarms } from "../src/shared/arch_trust.ts";
import { renderArchHtml } from "../src/server/arch_html.ts";
import { renderArchSvg } from "../src/server/arch_svg.ts";

const PTS = [[0, 0], [200, 0]];
const D = "M0,0 L200,0";
const base = (over = {}) => ({ status: { value: "built", kind: "DERIVED", evidence: "e" }, interaction: { value: "call", kind: "DERIVED", evidence: "e", opener: "a" }, checks: [], ...over });
const chk = (value) => ({ value, kind: "DERIVED", evidence: `ev-${value}` });

test("the icons are lucide's own geometry, copied byte for byte", () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "../node_modules/lucide-react/dist/esm/icons");
  for (const name of Object.keys(ICONS)) {
    const src = readFileSync(join(dir, `${name}.mjs`), "utf8");
    for (const [, attrs] of ICONS[name]) for (const [k, v] of Object.entries(attrs)) {
      if (v === "currentColor") continue;
      assert.ok(src.includes(`${k}: "${v}"`), `${name}: ${k}="${v}" is not lucide's`);
    }
  }
});

test("each channel draws its own mark and nothing else", () => {
  const plain = edgeMarks(base(), PTS, { d: D });
  assert.equal(plain.dash, null);
  assert.ok(plain.ownEnds && /M-9,-4.5 L0,0 L-9,4.5 z/.test(plain.markup), "a call: a filled head");
  assert.ok(!/data-edge-badges/.test(plain.markup), "no evidence, no badge");
  assert.equal(edgeMarks(base({ status: { value: "planned", kind: "PLANNED", evidence: "p" } }), PTS, { d: D }).dash, "8 5");
  assert.equal(edgeMarks(base({ status: { value: "observed", kind: "OBSERVED", evidence: "o" } }), PTS, { d: D }).linecap, "round");
  const tls = edgeMarks(base({ protection: { value: "tls", kind: "DERIVED", evidence: "https" } }), PTS, { d: D }).markup;
  assert.equal((tls.match(new RegExp(`d="${D}"`, "g")) ?? []).length, 2, "TLS: the double line");
  const mtls = edgeMarks(base({ protection: { value: "mtls", kind: "DERIVED", evidence: "cert" } }), PTS, { d: D }).markup;
  assert.ok(mtls.includes(ICONS.lock[1][1].d), "mutual TLS: a lock");
  for (const v of ["unknown", "mixed"]) {
    const m = edgeMarks(base({ protection: { value: v, kind: "DERIVED", evidence: "?" } }), PTS, { d: D }).markup;
    assert.ok(/>\?<\/text>/.test(m) && !m.includes(`d="${D}"`), `${v}: a "?" badge, never a line form`);
  }
  assert.ok(/M-6,0 L0,-5 L6,0 L0,5 z/.test(edgeMarks(base({ interaction: { ...base().interaction, value: "command" } }), PTS, { d: D }).markup), "command: a diamond");
  assert.ok(/<circle[^>]*r="3.5"/.test(edgeMarks(base({ interaction: { ...base().interaction, value: "stream" } }), PTS, { d: D }).markup), "stream: the opener's dot");
  assert.ok(edgeMarks(base({ interaction: { ...base().interaction, schedule: "daily" } }), PTS, { d: D }).markup.includes(ICONS.clock[1][1].d), "schedule: a clock");
  const msg = edgeMarks(base({ interaction: { ...base().interaction, value: "message" } }), PTS, { d: D }).markup;
  assert.ok(/fill="none"[^>]*stroke-width="1.75"/.test(msg) || /d="M-9,-4.5 L0,0 L-9,4.5" fill="none"/.test(msg), "message: an open head");
});

test("at most two check badges; the rest collapse into +n that names them; a channel switched off draws nothing", () => {
  const c = base({ checks: [chk("auth"), chk("schema"), chk("policy")] });
  const k = edgeMarks(c, PTS, { d: D });
  assert.equal(k.parts.badges.length, 3);
  assert.ok(/>\+1<\/text>/.test(k.markup));
  assert.deepEqual(k.more, ["policy decides (DERIVED): ev-policy"]);
  const noChecks = edgeMarks(c, PTS, { d: D, on: new Set(["status", "protection", "interaction"]) });
  assert.equal(noChecks.parts.badges.length, 0);
  const noEnds = edgeMarks(c, PTS, { d: D, on: new Set(["checks"]) });
  assert.equal(noEnds.ownEnds, false, "interaction off: the renderer keeps its own arrow");
});

test("badges sit on the middle third and keep clear of the label", () => {
  const k = edgeMarks(base({ checks: [chk("auth")] }), PTS, { d: D, avoid: { cx: 100, cy: 0, w: 40, h: 20 } });
  const cx = Number(/<circle cx="([\d.]+)"/.exec(k.parts.badges[0].svg)[1]);
  assert.ok(cx >= 200 / 3 && cx <= 400 / 3 && Math.abs(cx - 100) > 20 + 9, `badge at ${cx}`);
});

test("a crossing of two stated trust zones with no check and no proven encryption carries the one alarm", () => {
  const e = (id, from, to, channels) => ({ id, from, to, kind: "uses", protocol: "HTTP", protocolBasis: "-", count: 1, threads: [], confidence: "called", refs: [], source: "derived", channels });
  const m = {
    nodes: [], groups: [
      { id: "g1", kind: "trust", label: "inside", wraps: ["a"], source: "stated" },
      { id: "g2", kind: "trust", label: "outside", wraps: ["b", "c"], source: "stated" },
      { id: "g3", kind: "trust", label: "guess", wraps: ["d"], source: "proposed" },
    ],
    edges: [
      e("1", "a", "b", base({ protection: { value: "unknown", kind: "DERIVED", evidence: "?" } })),
      e("2", "a", "c", base({ protection: { value: "tls", kind: "DERIVED", evidence: "https" } })),
      e("3", "a", "b", base({ checks: [chk("auth")] })),
      e("4", "a", "d", base()),
      e("5", "b", "c", base()),
    ],
  };
  const out = withTrustAlarms(m).edges.map((x) => x.channels.alarm ?? null);
  assert.match(out[0], /inside → outside/);
  assert.deepEqual(out.slice(1), [null, null, null, null], "encrypted, checked, a proposed zone, one zone: no alarm");
  assert.ok(markSwatch({ channel: "checks", id: "checks:alarm", words: "-" }).includes(">!</text>"));
});

test("architecture.html and the pane's SVG draw the same marks the GUI does", () => {
  const html = renderArchHtml(model, { title: "demo" });
  const data = JSON.parse(/<script type="application\/json" id="vg-data">([\s\S]*?)<\/script>/.exec(html)[1].replace(/\u003c/g, "<"));
  const tools = data.lenses.tools;
  const w = tools.edges.find((x) => x.s.includes("api-worker") && x.t.includes("fetch"));
  assert.ok(w.g.own && w.g.double.includes('data-ch="protection"') && w.g.badges.length === 2);
  assert.ok(tools.marks.some((m) => m.id === "checks:schema") && !tools.marks.some((m) => m.id === "status:planned"));
  assert.ok(data.edges.find((x) => x.from.includes("api-worker")).grammar.some((l) => /^check: reply bound to a schema/.test(l)));
  const svg = renderArchSvg(model, "tools").svg;
  assert.ok(svg.includes('data-ch="protection"') && !svg.includes("var("), "the image carries concrete colours");
  assert.equal(renderArchHtml(model, { title: "demo" }), html, "byte-stable");
});

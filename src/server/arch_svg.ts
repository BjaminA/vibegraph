// THE MAP AS ONE SVG (2026-10-26, /vibegraph-control). The Claude Code pane
// draws an `Svg` (a static document, no script, at most 131,072 characters)
// and nothing else that could hold the map. This is that document, drawn from
// the same layout and routes as the GUI map and architecture.html
// (archLensData in arch_html.ts), so the three cannot disagree.
//
// Self-contained: concrete colours on every element (the host's stylesheet
// never reaches an image), its own background so text reads in either theme,
// and a light-mode override in its own <style>. Byte-stable: integer
// coordinates, the model's own order, no time. Over the size limit it drops
// edge labels, then draws the Bird's-eye lens instead, then no picture: a
// Markdown summary always comes with it, and the markup is never cut.

import type { ArchModelRecord, ArchNodeRecord } from "../shared/protocol.ts";
import { ARCH_LENSES, CARD_W } from "../webview/system/archLayout.ts";
import { archLensData, type ArchLensEdge } from "./arch_html.ts";

export const ARCH_SVG_CAP = 131072;
export type SvgLens = (typeof ARCH_LENSES)[number];

const DARK = { bg: "hsl(222 18% 9%)", node: "hsl(222 15% 15%)", text: "hsl(220 20% 92%)", text2: "hsl(220 12% 72%)", muted: "hsl(220 9% 52%)", thread: "hsl(172 55% 50%)", config: "hsl(38 35% 55%)", io: "hsl(212 70% 64%)", iow: "hsl(268 55% 70%)", iom: "hsl(212 25% 55%)", proposed: "hsl(190 20% 58%)", alarm: "hsl(0 70% 62%)" };
const LIGHT: typeof DARK = { bg: "hsl(220 20% 98%)", node: "hsl(0 0% 100%)", text: "hsl(222 25% 14%)", text2: "hsl(222 12% 34%)", muted: "hsl(220 9% 48%)", thread: "hsl(172 60% 32%)", config: "hsl(34 60% 38%)", io: "hsl(212 70% 44%)", iow: "hsl(268 45% 48%)", iom: "hsl(212 25% 45%)", proposed: "hsl(190 25% 40%)", alarm: "hsl(0 65% 42%)" };
type Tok = keyof typeof DARK;
// the HTML map's category → accent (arch_html.ts ACC)
const ACC: Record<string, Tok> = { frontend: "config", backend: "thread", scripts: "thread", agent: "thread", pipeline: "thread", platform: "iow", database: "iow", cache: "iom", queue: "io", model: "io", cloud: "io", external: "io", unknown: "muted" };
const STYLE = `@media (prefers-color-scheme: light){${(Object.keys(LIGHT) as Tok[]).map((k) => `.f-${k}{fill:${LIGHT[k]}}.s-${k}{stroke:${LIGHT[k]}}`).join("")}}`;

/** 2026-12-08 (PLAN-M-EXPLAIN E4): the edge grammar's marks (edge_marks.ts)
 *  name their colours as --em-* variables; an image gets concrete colours,
 *  each with the class that swaps it in light mode, like every other element. */
function concrete(markup: string, line: Tok): string {
  const tok = (k: string): Tok => (k === "line" ? line : k === "bg" ? "bg" : k === "badge" ? "thread" : k === "alarm" ? "alarm" : "muted");
  const paint = (pairs: Array<[string, Tok]>) =>
    `${pairs.map(([p, t]) => `${p}="${DARK[t]}"`).join(" ")} class="${pairs.map(([p, t]) => `${p === "fill" ? "f" : "s"}-${t}`).join(" ")}"`;
  return markup
    .replace(/style="([^"]*)"/g, (_, css: string) => paint(css.split(";").map((d) => /^(fill|stroke):var\(--em-(\w+)\)$/.exec(d.trim())).filter((m): m is RegExpExecArray => !!m).map((m) => [m[1], tok(m[2])])))
    .replace(/(fill|stroke)="var\(--em-(\w+)\)"/g, (_, p: string, k: string) => paint([[p, tok(k)]]));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const r0 = (n: number) => Math.round(n);
const fill = (t: Tok) => `fill="${DARK[t]}" class="f-${t}"`;
const stroke = (t: Tok) => `stroke="${DARK[t]}"`;

/** arch_html.ts's rounded() in Node: the routed points as a path with soft corners. */
function rounded(p: [number, number][]): string {
  let d = `M${r0(p[0][0])},${r0(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b] = p[i - 1], [x, y] = p[i], [c, e] = p[i + 1];
    const r = Math.min(8, Math.hypot(x - a, y - b) / 2, Math.hypot(c - x, e - y) / 2);
    d += ` L${r0(x - Math.sign(x - a) * r)},${r0(y - Math.sign(y - b) * r)} Q${r0(x)},${r0(y)} ${r0(x + Math.sign(c - x) * r)},${r0(y + Math.sign(e - y) * r)}`;
  }
  const l = p[p.length - 1];
  return `${d} L${r0(l[0])},${r0(l[1])}`;
}

export interface ArchSvg {
  lens: SvgLens;
  /** null when even the smallest drawing is over the limit: summaryMd says what it holds */
  svg: string | null;
  alt: string;
  summaryMd: string;
  boxes: number; edges: number; groups: number;
  chars: number;
  width: number; height: number;
  note?: string;
}

function draw(model: ArchModelRecord, lens: SvgLens, withLabels: boolean) {
  const d = archLensData(model, lens);
  const rec = new Map<string, ArchNodeRecord>([...model.nodes, ...d.records].map((n) => [n.id, n]));
  const groupById = new Map(model.groups.map((g) => [g.id, g]));
  const cards = d.nodes.filter((n) => !n.g);
  const groups = d.nodes.filter((n) => n.g);
  // the drawing's extent: every card, group and routed point, padded
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x: number, y: number, w = 0, h = 0) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); };
  for (const n of cards) grow(n.x, n.y, CARD_W, n.h);
  for (const n of groups) grow(n.x, n.y, n.w ?? 0, n.h);
  for (const e of d.edges) for (const [x, y] of e.p ?? []) grow(x, y);
  if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = 320; y1 = 80; }
  const pad = 24;
  const vx = r0(x0 - pad), vy = r0(y0 - pad), w = r0(x1 - x0 + 2 * pad), h = r0(y1 - y0 + 2 * pad);
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${w} ${h}" width="${w}" height="${h}" font-family="Inter,system-ui,sans-serif">`);
  out.push(`<style>${STYLE}</style>`);
  out.push(`<defs><marker id="m" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" ${fill("text2")}/></marker></defs>`);
  out.push(`<rect x="${vx}" y="${vy}" width="${w}" height="${h}" ${fill("bg")}/>`);
  for (const n of groups) {
    const g = groupById.get(n.g!);
    if (!g) continue;
    const plan = g.source === "planned", prop = plan || g.source === "proposed", inf = !plan && prop && !(g.evidence ?? []).length;
    const t: Tok = prop ? "proposed" : "config";
    out.push(`<g opacity="${inf ? 0.6 : 1}"><rect x="${r0(n.x)}" y="${r0(n.y)}" width="${r0(n.w ?? 0)}" height="${r0(n.h)}" rx="16" fill="${DARK[t]}" fill-opacity="0.05" ${stroke(t)} class="s-${t}"${prop ? ' stroke-dasharray="6 4"' : ""}/><text x="${r0(n.x + 12)}" y="${r0(n.y + 20)}" font-size="12" font-weight="600" ${fill("text")}>${esc(g.label)} <tspan font-size="11" font-weight="400" ${fill("muted")}>${esc(g.kind)}${plan ? " · planned" : prop ? (inf ? " · proposed · INFERRED" : " · proposed") : ""}</tspan></text></g>`);
  }
  for (const e of d.edges as ArchLensEdge[]) {
    if (!e.p || e.p.length < 2) continue;
    const t: Tok = e.hop ? "thread" : (ACC[rec.get(e.t)?.category ?? ""] ?? "muted");
    const label = withLabels && e.label && e.at ? e.label : "";
    const lw = label ? r0(label.length * 6.6 + 12) : 0;
    // the edge grammar where the edge has channels; the old weak dash otherwise
    const g = e.g;
    const dash = g ? (g.dash ? ` stroke-dasharray="${g.dash}"${g.cap ? ` stroke-linecap="${g.cap}"` : ""}` : "") : e.weak ? ' stroke-dasharray="5 4"' : "";
    const marks = g ? concrete(g.double + g.ends + g.badges.map((b) => b.svg).join(""), t) : "";
    out.push(`<g><path d="${rounded(e.p)}" fill="none" ${stroke(t)} class="s-${t}" stroke-width="${e.hop ? 2 : 1.5}" opacity="${e.weak ? 0.55 : 0.85}"${dash}${g?.own ? "" : ' marker-end="url(#m)"'}/>${marks}${label ? `<rect x="${r0(e.at!.cx - lw / 2)}" y="${r0(e.at!.cy - 10)}" width="${lw}" height="20" rx="4" ${fill("bg")} opacity="0.92"/><text x="${r0(e.at!.cx)}" y="${r0(e.at!.cy + 4)}" text-anchor="middle" font-size="11" font-family="JetBrains Mono,ui-monospace,monospace" ${fill(e.weak ? "muted" : "text2")}>${esc(label)}</text>` : ""}<title>${esc(e.full || e.label || `${e.s} to ${e.t}`)}</title></g>`);
  }
  for (const n of cards) {
    const r = rec.get(n.id);
    if (!r) continue;
    const t: Tok = ACC[r.category ?? ""] ?? "muted";
    out.push(`<g><rect x="${r0(n.x)}" y="${r0(n.y)}" width="${CARD_W}" height="${r0(n.h)}" rx="${r.kind === "tool" ? 8 : 14}" fill="${DARK.node}" ${stroke(t)} class="f-node s-${t}"${r.source === "proposed" || r.source === "planned" ? ' stroke-dasharray="5 4"' : ""}/><text x="${r0(n.x + 16)}" y="${r0(n.y + 23)}" font-size="13" font-weight="600"${r.kind === "tool" ? ' font-family="JetBrains Mono,ui-monospace,monospace"' : ""} ${fill("text")}>${esc(cut(r.label, 30))}</text><text x="${r0(n.x + 16)}" y="${r0(n.y + 41)}" font-size="11" ${fill("muted")}>${esc(cut(r.sublabel ?? "", 40))}</text><title>${esc(`${r.label}\n${r.sublabel ?? ""}`)}</title></g>`);
  }
  out.push("</svg>");
  return { svg: out.join(""), w, h, d, rec, cards: cards.length, groups: groups.length };
}

function summary(model: ArchModelRecord, lens: SvgLens, cardIds: string[], rec: Map<string, ArchNodeRecord>, edges: ArchLensEdge[], max = 60): string {
  const label = (id: string) => rec.get(id)?.label ?? id;
  const lines = [`**${lens} lens: ${cardIds.length} box${cardIds.length === 1 ? "" : "es"}, ${edges.length} edge${edges.length === 1 ? "" : "s"}**`, ""];
  for (const id of cardIds.slice(0, max)) lines.push(`- ${label(id)}${rec.get(id)?.sublabel ? ` (${rec.get(id)!.sublabel})` : ""}`);
  if (cardIds.length > max) lines.push(`- and ${cardIds.length - max} more`);
  if (edges.length) {
    lines.push("", "**Edges**", "");
    for (const e of edges.slice(0, max)) lines.push(`- ${label(e.s)} → ${label(e.t)}${e.full || e.label ? `: ${e.full || e.label}` : ""}`);
    if (edges.length > max) lines.push(`- and ${edges.length - max} more`);
  }
  if (model.groups.length) lines.push("", `Groups: ${model.groups.map((g) => g.label).join(", ")}`);
  return lines.join("\n");
}

/** The lens as an SVG within `maxChars`, or the smaller forms in order, saying which. */
export function renderArchSvg(model: ArchModelRecord, lens: SvgLens, opts: { maxChars?: number } = {}): ArchSvg {
  const cap = opts.maxChars ?? ARCH_SVG_CAP;
  const tries: Array<{ lens: SvgLens; labels: boolean; note?: string }> = [
    { lens, labels: true },
    { lens, labels: false, note: "edge labels left out to fit the pane (open the viewer for them)" },
    ...(lens !== "birdseye" ? [{ lens: "birdseye" as SvgLens, labels: true, note: `the ${lens} lens is too large for the pane: the Bird's-eye lens is drawn instead (open the viewer for ${lens})` }] : []),
  ];
  let last: ReturnType<typeof draw> | null = null;
  for (const t of tries) {
    const r = draw(model, t.lens, t.labels);
    last = r;
    if (r.svg.length <= cap) {
      const cards = r.d.nodes.filter((n) => !n.g).map((n) => n.id);
      return {
        lens: t.lens, svg: r.svg, alt: `Architecture map, ${t.lens} lens: ${r.cards} boxes, ${r.d.edges.length} edges${r.groups ? `, ${r.groups} groups` : ""}`,
        summaryMd: summary(model, t.lens, cards, r.rec, r.d.edges), boxes: r.cards, edges: r.d.edges.length, groups: r.groups, chars: r.svg.length, width: r.w, height: r.h,
        ...(t.note ? { note: t.note } : {}),
      };
    }
  }
  const r = draw(model, lens, false);
  const cards = r.d.nodes.filter((n) => !n.g).map((n) => n.id);
  return {
    lens, svg: null, alt: `Architecture map, ${lens} lens: ${r.cards} boxes, ${r.d.edges.length} edges`,
    summaryMd: summary(model, lens, cards, r.rec, r.d.edges), boxes: r.cards, edges: r.d.edges.length, groups: r.groups, chars: last?.svg.length ?? 0, width: r.w, height: r.h,
    note: `the map is too large to draw in the pane (${last?.svg.length ?? 0} characters, the limit is ${cap}): the boxes and edges are listed instead; open the viewer for the picture`,
  };
}

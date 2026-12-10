// THE EDGE GRAMMAR, DRAWN (2026-12-08, PLAN-M-EXPLAIN E4). One function turns
// an edge's channels (edge_grammar.ts) and its routed points into SVG markup,
// so the GUI map (ArchEdge.tsx), architecture.html and the pane's SVG
// (arch_svg.ts) draw the same marks and cannot disagree.
//
//   status       the line's dash: solid built, dashed planned, dotted observed
//   protection   a double line for TLS, plus a lock for mutual TLS; "?" when
//                not known or mixed (never a single line, which would claim
//                "no encryption"); nothing where no network is crossed
//   interaction  the ends: filled head call, open head message, heads at both
//                ends stream (with a dot where it is opened), a diamond at the
//                runner for a command, a clock at the start for a schedule
//   checks       badges on the middle third, at most MAX_BADGES then "+n",
//                each on a disc that cuts the line behind it; a crossing of
//                two stated trust zones with no check is the hollow "!"
//
// Colours are CSS variables the renderer sets on the edge's group: --em-line
// (the edge's own colour), --em-bg (the canvas), --em-badge (the one accent,
// badges only), --em-muted, --em-alarm. Colour is not a channel: every mark
// differs in shape. Each element carries data-ch (its channel), so a viewer
// can hide a channel with CSS. Icons are lucide's own geometry (ISC), copied
// so the server can draw them; test:edge-grammar pins each copy to lucide.

import { CHANNELS, MARK_WORDS, MAX_BADGES, channelLines, type ChannelName, type EdgeChannels, type Mark } from "./edge_grammar.ts";

type Pt = [number, number];
type IconNode = Array<[string, Record<string, string>]>;

/** lucide-react 1.14 __iconNode, without the React keys. */
export const ICONS: Record<string, IconNode> = {
  shield: [["path", { d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" }]],
  "key-round": [
    ["path", { d: "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" }],
    ["circle", { cx: "16.5", cy: "7.5", r: ".5", fill: "currentColor" }],
  ],
  construction: [
    ["rect", { x: "2", y: "6", width: "20", height: "8", rx: "1" }],
    ["path", { d: "M17 14v7" }], ["path", { d: "M7 14v7" }], ["path", { d: "M17 3v3" }], ["path", { d: "M7 3v3" }],
    ["path", { d: "M10 14 2.3 6.3" }], ["path", { d: "m14 6 7.7 7.7" }], ["path", { d: "m8 6 8 8" }],
  ],
  braces: [
    ["path", { d: "M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1" }],
    ["path", { d: "M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1" }],
  ],
  funnel: [["path", { d: "M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z" }]],
  "arrow-left-right": [["path", { d: "M8 3 4 7l4 4" }], ["path", { d: "M4 7h16" }], ["path", { d: "m16 21 4-4-4-4" }], ["path", { d: "M20 17H4" }]],
  lock: [["rect", { width: "18", height: "11", x: "3", y: "11", rx: "2", ry: "2" }], ["path", { d: "M7 11V7a5 5 0 0 1 10 0v4" }]],
  clock: [["circle", { cx: "12", cy: "12", r: "10" }], ["path", { d: "M12 6v6l4 2" }]],
};

/** Each check's badge icon, as the proposal names them. */
export const CHECK_ICON: Record<string, string> = {
  auth: "shield", credential: "key-round", policy: "construction", schema: "braces", allowlist: "funnel", handshake: "arrow-left-right",
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const n1 = (v: number) => Math.round(v * 10) / 10;
const V = (k: string) => `var(--em-${k})`;

/** A lucide icon at (x, y), `size` pixels, stroked in `colour`. */
export function iconSvg(name: string, x: number, y: number, size: number, colour: string): string {
  const s = size / 24;
  const parts = (ICONS[name] ?? []).map(([tag, a]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v === "currentColor" ? colour : esc(v)}"`).join(" ")}/>`).join("");
  return `<g transform="translate(${n1(x - size / 2)},${n1(y - size / 2)}) scale(${n1(s * 1000) / 1000})" fill="none" style="stroke:${colour}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${parts}</g>`;
}

// ── geometry along the routed polyline ──
function segs(p: Pt[]) {
  const out: Array<{ a: Pt; b: Pt; len: number; at: number }> = [];
  let at = 0;
  for (let i = 1; i < p.length; i++) {
    const len = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (len > 0) out.push({ a: p[i - 1], b: p[i], len, at });
    at += len;
  }
  return { list: out, total: at };
}
function along(p: Pt[], d: number): { x: number; y: number; ang: number; seg: number } {
  const { list, total } = segs(p);
  const dd = Math.max(0, Math.min(total, d));
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (dd <= s.at + s.len || i === list.length - 1) {
      const t = s.len ? (dd - s.at) / s.len : 0;
      return { x: s.a[0] + (s.b[0] - s.a[0]) * t, y: s.a[1] + (s.b[1] - s.a[1]) * t, ang: Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]), seg: i };
    }
  }
  return { x: p[0][0], y: p[0][1], ang: 0, seg: 0 };
}
const deg = (r: number) => n1((r * 180) / Math.PI);

export interface MarkBox { cx: number; cy: number; w: number; h: number }
export interface EdgeMarkOpts {
  /** the path the renderer draws, for the double line */
  d: string;
  /** channels drawn; the rest are left to the renderer's plain line */
  on?: ReadonlySet<ChannelName>;
  /** the label's box, which badges keep clear of */
  avoid?: MarkBox | null;
}
export interface EdgeDraw {
  /** the status channel's dash for the renderer's own line (null = solid) */
  dash: string | null;
  linecap: "round" | null;
  /** the renderer drops its own arrowhead: the ends are in the markup */
  ownEnds: boolean;
  /** SVG elements, drawn after the line */
  markup: string;
  /** the same, by channel, for a page that switches channels without redrawing
   *  (architecture.html): the double line, the ends, each badge */
  parts: { double: string; ends: string; badges: Array<{ ch: ChannelName; svg: string }> };
  /** the channels in words, for a title or an inspector */
  lines: string[];
  /** badges that did not fit, said in words (the "+n") */
  more: string[];
}

export const STATUS_DASH: Record<string, { dash: string | null; cap: "round" | null }> = {
  built: { dash: null, cap: null }, planned: { dash: "8 5", cap: null }, observed: { dash: "1.5 4", cap: "round" },
};
const BADGE_R = 9, STEP = 20;

/** The grammar for one edge, or null when it carries no channels. */
export function edgeMarks(c: EdgeChannels | undefined, pts: Pt[], opts: EdgeMarkOpts): EdgeDraw | null {
  if (!c || pts.length < 2) return null;
  const on = opts.on ?? new Set(CHANNELS);
  let double = "", ends = "";
  const st = on.has("status") ? STATUS_DASH[c.status.value] : STATUS_DASH.built;
  const dashAttr = st.dash ? ` stroke-dasharray="${st.dash}"${st.cap ? ` stroke-linecap="${st.cap}"` : ""}` : "";

  // protection: the double line, under everything else
  const prot = on.has("protection") ? c.protection : undefined;
  if (prot && (prot.value === "tls" || prot.value === "mtls")) {
    double = (`<g data-ch="protection" fill="none"><path d="${opts.d}" style="stroke:${V("line")}" stroke-width="4.5"${dashAttr}/><path d="${opts.d}" style="stroke:${V("bg")}" stroke-width="1.5"${dashAttr}/></g>`);
  }

  // interaction: the ends
  const ownEnds = on.has("interaction");
  if (ownEnds) {
    const head = along(pts, Infinity), tail = along(pts, 0);
    const end = (x: number, y: number, ang: number, open: boolean) => open
      ? `<path transform="translate(${n1(x)},${n1(y)}) rotate(${deg(ang)})" d="M-9,-4.5 L0,0 L-9,4.5" fill="none" style="stroke:${V("line")}" stroke-width="1.75" stroke-linejoin="round"/>`
      : `<path transform="translate(${n1(x)},${n1(y)}) rotate(${deg(ang)})" d="M-9,-4.5 L0,0 L-9,4.5 z" style="fill:${V("line")}"/>`;
    const v = c.interaction.value;
    const g: string[] = [end(head.x, head.y, head.ang, v === "message")];
    if (v === "stream") {
      g.push(end(tail.x, tail.y, tail.ang + Math.PI, false));
      const o = along(pts, 13);
      g.push(`<circle cx="${n1(o.x)}" cy="${n1(o.y)}" r="3.5" style="fill:${V("line")}"><title>${esc(`opened by ${c.interaction.opener}`)}</title></circle>`);
    }
    let at = 0;
    if (v === "command") {
      const m = along(pts, 7);
      g.push(`<path transform="translate(${n1(m.x)},${n1(m.y)}) rotate(${deg(m.ang)})" d="M-6,0 L0,-5 L6,0 L0,5 z" style="fill:${V("bg")};stroke:${V("line")}" stroke-width="1.5"/>`);
      at = 14;
    }
    if (c.interaction.schedule) {
      // near the start, but never over the label
      const a = opts.avoid;
      const free = (p: { x: number; y: number }) => !a || Math.abs(p.x - a.cx) > a.w / 2 + 8 || Math.abs(p.y - a.cy) > a.h / 2 + 8;
      const k = [16, 40, 64, 88].map((s) => along(pts, at + s)).find(free) ?? along(pts, at + 16);
      g.push(`<g><circle cx="${n1(k.x)}" cy="${n1(k.y)}" r="8" style="fill:${V("bg")}"/>${iconSvg("clock", k.x, k.y, 13, V("line"))}<title>${esc(c.interaction.schedule)}</title></g>`);
    }
    ends = `<g data-ch="interaction">${g.join("")}</g>`;
  }

  // badges: protection's lock or "?", the checks, the alarm
  // a PARTIAL check (held at only some call sites) is a dashed ring in the
  // muted colour: its own shape, so it is never read as the whole check
  type Badge = { ch: ChannelName; body: (x: number, y: number) => string; title: string; colour: string; partial?: boolean };
  const disc = (x: number, y: number, col: string, partial = false) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${BADGE_R}" style="fill:${V("bg")};stroke:${col}" stroke-width="1.25"${partial ? ` stroke-dasharray="2.5 2" data-partial="1"` : ""}/>`;
  const text = (x: number, y: number, t: string, col: string) => `<text x="${n1(x)}" y="${n1(y + 4)}" text-anchor="middle" font-size="11" font-weight="600" font-family="Inter,system-ui,sans-serif" style="fill:${col}">${esc(t)}</text>`;
  const badges: Badge[] = [];
  if (prot?.value === "mtls") badges.push({ ch: "protection", colour: V("badge"), title: `${MARK_WORDS["protection:mtls"].words}: ${prot.evidence}`, body: (x, y) => iconSvg("lock", x, y, 11, V("badge")) });
  if (prot && (prot.value === "unknown" || prot.value === "mixed")) {
    badges.push({ ch: "protection", colour: V("muted"), title: `${MARK_WORDS[`protection:${prot.value}`].words}: ${prot.evidence}`, body: (x, y) => text(x, y, "?", V("muted")) });
  }
  const more: string[] = [];
  if (on.has("checks")) {
    c.checks.forEach((k, i) => {
      const title = `${MARK_WORDS[`checks:${k.value}`].words}${k.of ? `, ${MARK_WORDS["checks:partial"].words}: ${k.of.n} of ${k.of.m}` : ""} (${k.kind}): ${k.evidence}`;
      const col = k.of ? V("muted") : V("badge");
      if (i < MAX_BADGES) badges.push({ ch: "checks", colour: col, partial: !!k.of, title, body: (x, y) => iconSvg(CHECK_ICON[k.value] ?? "shield", x, y, 11, col) });
      else more.push(title);
    });
    if (more.length) badges.push({ ch: "checks", colour: V("muted"), title: more.join("\n"), body: (x, y) => text(x, y, `+${more.length}`, V("muted")) });
    if (c.alarm) badges.push({ ch: "checks", colour: V("alarm"), title: `${MARK_WORDS["checks:alarm"].words}: ${c.alarm}`, body: (x, y) => text(x, y, "!", V("alarm")) });
  }
  const placed: Array<{ ch: ChannelName; svg: string }> = [];
  if (badges.length) {
    const { total, list } = segs(pts);
    const half = ((badges.length - 1) * STEP) / 2 + BADGE_R;
    const clear = (x: number, y: number, ang: number) => {
      const a = opts.avoid;
      if (!a) return true;
      // the row's half-extent along the line (`half` holds a disc's radius) and across it
      const ex = Math.abs(Math.cos(ang)) * half + Math.abs(Math.sin(ang)) * BADGE_R;
      const ey = Math.abs(Math.sin(ang)) * half + Math.abs(Math.cos(ang)) * BADGE_R;
      return Math.abs(x - a.cx) > a.w / 2 + ex || Math.abs(y - a.cy) > a.h / 2 + ey;
    };
    // the middle third first, nearest the middle; the row on one straight run;
    // past the middle third only when the label leaves no room inside it
    let pick: ReturnType<typeof along> | null = null;
    for (const f of [0.5, 0.42, 0.58, 0.38, 0.62, 0.34, 0.66, 0.26, 0.74, 0.2, 0.8]) {
      const p = along(pts, total * f);
      const s = list[p.seg];
      const fits = s && total * f - half >= s.at && total * f + half <= s.at + s.len;
      if (fits && clear(p.x, p.y, p.ang)) { pick = p; break; }
      pick ??= fits ? p : null;
    }
    pick ??= along(pts, total / 2);
    const ux = Math.cos(pick.ang), uy = Math.sin(pick.ang);
    badges.forEach((b, i) => {
      const o = (i - (badges.length - 1) / 2) * STEP;
      const x = pick!.x + ux * o, y = pick!.y + uy * o;
      placed.push({ ch: b.ch, svg: `<g data-ch="${b.ch}">${disc(x, y, b.colour, b.partial)}${b.body(x, y)}<title>${esc(b.title)}</title></g>` });
    });
  }
  const markup = double + ends + (placed.length ? `<g data-edge-badges>${placed.map((b) => b.svg).join("")}</g>` : "");
  return { dash: st.dash, linecap: st.cap, ownEnds, markup, parts: { double, ends, badges: placed }, lines: channelLines(c), more };
}

/** A straight edge carrying only this mark, for the legend. */
function sample(m: Mark): EdgeChannels {
  const v = m.id.split(":")[1];
  const base: EdgeChannels = { status: { value: "built", kind: "DERIVED", evidence: "-" }, interaction: { value: "call", kind: "DERIVED", evidence: "-", opener: "-" }, checks: [] };
  if (m.channel === "status") return { ...base, status: { ...base.status, value: v as EdgeChannels["status"]["value"] } };
  if (m.channel === "protection") return { ...base, protection: { value: v as NonNullable<EdgeChannels["protection"]>["value"], kind: "DERIVED", evidence: "-" } };
  if (m.channel === "interaction") {
    if (v === "schedule") return { ...base, interaction: { ...base.interaction, schedule: "-" } };
    if (v === "opener") return { ...base, interaction: { ...base.interaction, value: "stream" } };
    return { ...base, interaction: { ...base.interaction, value: v as EdgeChannels["interaction"]["value"] } };
  }
  if (v === "alarm") return { ...base, alarm: "-" };
  if (v === "partial") return { ...base, checks: [{ value: "auth", kind: "DERIVED", evidence: "-", of: { n: 1, m: 2, missing: ["-"] } }] };
  return { ...base, checks: [{ value: v as EdgeChannels["checks"][number]["value"], kind: "DERIVED", evidence: "-" }] };
}

export const SWATCH_W = 56, SWATCH_H = 20;

/** The legend's picture of one mark: a short line drawn by edgeMarks with only that mark's channel on (the inside of an <svg>). */
export function markSwatch(m: Mark): string {
  const d = `M4,10 L${SWATCH_W - 4},10`;
  const k = edgeMarks(sample(m), [[4, 10], [SWATCH_W - 4, 10]], { d, on: new Set([m.channel]) });
  const dash = k?.dash ? ` stroke-dasharray="${k.dash}"${k.linecap ? ` stroke-linecap="${k.linecap}"` : ""}` : "";
  return `<path d="${d}" fill="none" style="stroke:${V("line")}" stroke-width="1.5"${dash}/>${(k?.markup ?? "").replace(/<title>[^<]*<\/title>/g, "")}`;
}

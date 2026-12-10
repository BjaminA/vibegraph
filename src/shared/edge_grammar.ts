// THE EDGE GRAMMAR, shared (2026-12-08, PLAN-M-EXPLAIN E4). The types every
// reader of an edge's channels uses (src/server/edge_channels.ts derives them;
// the map, architecture.html, the SVG and the Explain page draw them), and the
// words for each mark. Pure and webview-safe.
//
// Four channels, each read on its own, so they combine freely and a viewer can
// switch any one off. Colour is not a channel: every mark reads in greyscale.
// The values and their words are terms of describe-vocabulary.json.

import { DESCRIBE_VOCABULARY } from "./describe_vocab.ts";

export type ChannelKind = "DERIVED" | "STATED" | "PLANNED" | "OBSERVED";
export interface ChannelValue<T extends string> { value: T; kind: ChannelKind; evidence: string }
export type EdgeStatus = "built" | "planned" | "observed";
export type Protection = "none" | "tls" | "mtls" | "mixed" | "unknown";
export type Interaction = "call" | "message" | "stream" | "command";
export type Check = "auth" | "credential" | "policy" | "schema" | "allowlist" | "handshake";
/** A check, and where it holds: `of` when it holds at only some call sites
 *  (n of m, and the sites without it). A partial check is drawn apart and
 *  proves nothing for the edge. */
export interface CheckValue extends ChannelValue<Check> { of?: { n: number; m: number; missing: string[] } }
/** A STATED value that disagrees with what the code shows: both are said. */
export interface StatedConflict { channel: "protection" | "checks"; stated: string; derived: string; evidence: string }

export interface EdgeChannels {
  status: ChannelValue<EdgeStatus>;
  /** absent where encryption does not apply (a local process, a file) */
  protection?: ChannelValue<Protection>;
  /** `opener` is the box that opens the connection (the dot); `schedule` the clock */
  interaction: ChannelValue<Interaction> & { opener: string; schedule?: string };
  checks: CheckValue[];
  /** a crossing between two stated trust groups with no check and no proven encryption */
  alarm?: string;
  /** stated connection facts that disagree with the code (connection_facts.ts) */
  conflicts?: StatedConflict[];
}

/** A check that holds for the whole edge (at every call site). */
export const wholeCheck = (k: CheckValue) => !k.of;

export type ChannelName = "status" | "protection" | "interaction" | "checks";
export const CHANNELS: ChannelName[] = ["status", "protection", "interaction", "checks"];

/** One mark of the grammar, as the legend says it. `term` is the mark's term
 *  in describe-vocabulary.json, where its words come from. */
export interface Mark { channel: ChannelName; id: string; words: string; term: string }

/** The vocabulary facet each channel takes its words from. */
export const CHANNEL_FACET: Record<ChannelName, "edge-status" | "protection" | "interaction" | "check"> = {
  status: "edge-status", protection: "protection", interaction: "interaction", checks: "check",
};

// every mark is a term of describe-vocabulary.json: what the code shows of a
// check is a credential SENT; whether the far side checks it is the far side's
// code (or a stated fact), so `checks:auth` says no more than that
export const MARK_WORDS: Record<string, Mark> = Object.fromEntries(CHANNELS.flatMap((ch) =>
  Object.entries(DESCRIBE_VOCABULARY.facets[CHANNEL_FACET[ch]].terms).filter(([, t]) => !t.abstract)
    .map(([v, t]) => [`${ch}:${v}`, { channel: ch, id: `${ch}:${v}`, words: t.words, term: `${CHANNEL_FACET[ch]}:${v}` }])));

/** The terms one edge's channels say, for a description two systems compare. */
export function channelTerms(c: EdgeChannels | undefined): string[] {
  return marksOf(c).filter((m) => m !== "interaction:opener").map((m) => MARK_WORDS[m].term);
}

/** At most this many badges are drawn on a line; the rest collapse into "+n". */
export const MAX_BADGES = 2;

/** The marks one edge uses, for a legend that shows only what is drawn. */
export function marksOf(c: EdgeChannels | undefined, on: ReadonlySet<ChannelName> = new Set(CHANNELS)): string[] {
  if (!c) return [];
  const out: string[] = [];
  if (on.has("status")) out.push(`status:${c.status.value}`);
  if (on.has("protection") && c.protection) out.push(`protection:${c.protection.value}`);
  if (on.has("interaction")) {
    // the dot is drawn on a stream only: on a call the arrow already says who opens it
    out.push(`interaction:${c.interaction.value}`, ...(c.interaction.value === "stream" ? ["interaction:opener"] : []));
    if (c.interaction.schedule) out.push("interaction:schedule");
  }
  if (on.has("checks")) {
    for (const k of c.checks) out.push(`checks:${k.value}`);
    if (c.checks.some((k) => k.of)) out.push("checks:partial");
    if (c.alarm) out.push("checks:alarm");
  }
  return out;
}

/** The marks a set of edges uses, in the legend's order. */
export function legendMarks(edges: ReadonlyArray<{ channels?: EdgeChannels }>, on?: ReadonlySet<ChannelName>): Mark[] {
  const used = new Set(edges.flatMap((e) => marksOf(e.channels, on)));
  return Object.values(MARK_WORDS).filter((m) => used.has(m.id));
}

/** The channels of one edge in plain words, one line each, with their evidence. */
export function channelLines(c: EdgeChannels): string[] {
  const k = (v: ChannelValue<string>) => `${v.kind}: ${v.evidence}`;
  return [
    `status: ${MARK_WORDS[`status:${c.status.value}`].words} (${k(c.status)})`,
    ...(c.protection ? [`protection: ${MARK_WORDS[`protection:${c.protection.value}`].words} (${k(c.protection)})`] : []),
    `interaction: ${MARK_WORDS[`interaction:${c.interaction.value}`].words}${c.interaction.schedule ? `, ${c.interaction.schedule}` : ""}; opened by ${c.interaction.opener} (${k(c.interaction)})`,
    ...c.checks.map((x) => `check: ${MARK_WORDS[`checks:${x.value}`].words}${x.of ? `, PARTIAL: ${x.of.n} of ${x.of.m} call sites` : ""} (${k(x)})`),
    ...(c.conflicts ?? []).map((x) => `STATED and DERIVED disagree on ${x.channel}: stated ${x.stated}, the code shows ${x.derived} (${x.evidence})`),
    ...(c.alarm ? [`ALARM: ${c.alarm}`] : []),
  ];
}

const joinEv = (a: string, b: string) => (a === b ? a : `${a}; ${b}`).slice(0, 400);

/**
 * Two edges folded into one line (the Overview folds tools into a category
 * box, arch_collapse.ts): the line may claim only what holds for both. Equal
 * values stay; a protection that differs is mixed (unknown if either is); a
 * check stays only if both carry it; an alarm is never folded away. A member
 * no call site describes leaves the fold with no channels: nothing was read.
 */
export function foldChannels(a: EdgeChannels | undefined, b: EdgeChannels | undefined): EdgeChannels | undefined {
  if (!a || !b) return undefined;
  const status = a.status.value === b.status.value ? { ...a.status, evidence: joinEv(a.status.evidence, b.status.evidence) }
    : { value: "built" as const, kind: a.status.kind, evidence: `folded lines differ: ${a.status.value} and ${b.status.value}` };
  let protection: EdgeChannels["protection"];
  const pa = a.protection, pb = b.protection;
  if (pa && pb) {
    protection = pa.value === pb.value ? { ...pa, evidence: joinEv(pa.evidence, pb.evidence) }
      : { value: pa.value === "unknown" || pb.value === "unknown" ? "unknown" : "mixed", kind: "DERIVED", evidence: joinEv(`${pa.value}: ${pa.evidence}`, `${pb.value}: ${pb.evidence}`) };
  } else if (pa || pb) {
    const p = (pa ?? pb)!;
    protection = { ...p, evidence: `${p.evidence} (a folded line crosses no network)`.slice(0, 400) };
  }
  const when = [...new Set([a.interaction.schedule, b.interaction.schedule].filter((x): x is string => !!x))].join("; ");
  const interaction = {
    ...a.interaction,
    evidence: a.interaction.value === b.interaction.value ? joinEv(a.interaction.evidence, b.interaction.evidence) : `folded lines differ: ${a.interaction.value} and ${b.interaction.value}`,
    ...(when ? { schedule: when } : {}),
  };
  // a check stays only if both carry it; partial in either, it is partial in the fold
  const checks: CheckValue[] = a.checks.filter((x) => b.checks.some((y) => y.value === x.value)).map((x) => {
    const y = b.checks.find((z) => z.value === x.value)!;
    const of = x.of || y.of ? { n: (x.of?.n ?? 1) + (y.of?.n ?? 1), m: (x.of?.m ?? 1) + (y.of?.m ?? 1), missing: [...(x.of?.missing ?? []), ...(y.of?.missing ?? [])].slice(0, 6) } : undefined;
    return { ...x, evidence: joinEv(x.evidence, y.evidence), ...(of ? { of } : {}) };
  });
  const alarm = a.alarm ?? b.alarm;
  const conflicts = [...(a.conflicts ?? []), ...(b.conflicts ?? [])];
  return { status, ...(protection ? { protection } : {}), interaction, checks, ...(alarm ? { alarm } : {}), ...(conflicts.length ? { conflicts } : {}) };
}

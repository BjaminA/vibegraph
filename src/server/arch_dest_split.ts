// One `uses` line per destination (2026-12-09, a field review of the edge
// grammar: "the Worker's line to fetch is '?' while five of its six calls go
// to three named HTTPS services"). A client tool's line is split by where its
// requests go, scheme://host as the code names it (edge_url_read.ts), plus
// one line for the requests whose URL the code does not name, which stays on
// the tool's own box. Each named destination is a box of its own, the tool's
// copy with the host as its label, so a stated group that holds outside
// services by their role holds each destination. Split only when the sites go
// to two or more places: a line to one destination is drawn as before.

import type { ArchNodeRecord } from "../shared/protocol.ts";
import { isLoopback, siteDestinations, UNNAMED, type UrlInputs } from "./edge_url_read.ts";

/** Roles whose calls name where they go by a URL. */
const DEST_ROLES = new Set(["http-client", "model-api", "remote"]);
/** At most this many named destinations get a box; the rest stay on the tool's line. */
const MAX_DESTS = 8;

type Site = { file: string; nodeId: string };
/** `dest`: the named destination a box stands for; `dests`: the destinations this line reads */
export interface DestPart { to: string; dest: string | null; dests?: ReadonlySet<string>; sites: Site[] }

const parse = (dest: string) => { const m = /^([a-z][a-z0-9+.-]*):\/\/(.*)$/.exec(dest); return m ? { scheme: m[1], host: m[2] } : null; };
/** The destination box's id: the tool's, then @host (and the scheme when it is not https). */
export const destId = (tool: string, dest: string) => {
  const u = parse(dest);
  return u ? `${tool}@${u.host}${u.scheme === "https" ? "" : `:${u.scheme}`}` : tool;
};

/** The parts of one edge: one per destination, or the edge whole. */
export function destParts(e: { kind: string; to: string }, sites: Site[], role: string | null, ctx: UrlInputs): DestPart[] {
  const whole = [{ to: e.to, dest: null, sites }];
  if (e.kind !== "uses" || !role || !DEST_ROLES.has(role) || sites.length < 2) return whole;
  const by = siteDestinations(sites, ctx);
  if (by.size < 2) return whole;
  // loopback stays on the tool's own line: it is this machine, not a destination box
  const named = [...by.keys()].filter((d) => d !== UNNAMED && parse(d) && parse(d)!.host && !isLoopback(parse(d))).sort();
  const kept = named.slice(0, MAX_DESTS);
  const rest = [...by].filter(([d]) => !kept.includes(d)).flatMap(([, s]) => s);
  const parts: DestPart[] = kept.map((d) => ({ to: destId(e.to, d), dest: d, dests: new Set([d]), sites: by.get(d)! }));
  if (rest.length) parts.push({ to: e.to, dest: null, dests: new Set([...by.keys()].filter((d) => !kept.includes(d))), sites: [...new Map(rest.map((s) => [`${s.file}|${s.nodeId}`, s])).values()] });
  return parts;
}

/** A destination's box: the tool's record, named by its host. */
export function destNode(tool: ArchNodeRecord, dest: string, threads: string[], refs: ArchNodeRecord["refs"]): ArchNodeRecord {
  const u = parse(dest)!;
  return {
    ...tool, id: destId(tool.id, dest), label: u.host,
    sublabel: `${u.scheme} · through ${tool.label}`,
    threads: [...threads].sort(), refs: (refs ?? []).slice(0, 8),
  };
}

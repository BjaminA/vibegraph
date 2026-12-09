// E6 (PLAN-M-EXPLAIN.md, 2026-12-08): OBSERVED facts, with dates. A session or
// a person that checks a live system leaves what it saw: the fact, the
// command it ran and what came back, when, and for how long the answer may be
// trusted. `.vibegraph/observed.json`, meant to be committed, so the next
// reader sees the check and its age. Nothing here is a verdict about the code
// and nothing is agreed: an observation is what one check returned once.
//
// Past its lifetime an observation is OLD, said beside it, never dropped and
// never read as current. A command or result that looks like it holds a
// credential is refused (the file is committed).

import * as fs from "fs";
import * as path from "path";
import { say } from "../shared/describe_vocab.ts";

export interface Observation {
  id: string;
  fact: string;
  command: string;
  result: string;
  /** when it was observed, ISO */
  at: string;
  /** how long the answer may be read as current */
  lifetimeHours: number;
  /** a map item it is about: a box or edge id, a planned item (plan:<id>), a host */
  about?: string;
  by: "human" | "agent";
  via?: string;
}
export interface ObservedFile { version: 1; observations: Observation[] }

export const OBSERVED_FILE = ".vibegraph/observed.json";
export const DEFAULT_LIFETIME_HOURS = 24 * 7;
const MAX_LIFETIME_HOURS = 24 * 365;
const LIMITS = { fact: 200, command: 300, result: 300, about: 160 };

/** Credential shapes a committed file must not hold. */
const SECRET = [
  /\bBearer\s+[A-Za-z0-9._~+/-]{12,}/i,
  /\b(sk|pk|rk)-[A-Za-z0-9_-]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(token|secret|password|passwd|api[_-]?key|apikey)\s*[=:]\s*["']?[^\s"'&]{6,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /:\/\/[^\s/:@]+:[^\s/@]+@/,
];
export const looksSecret = (s: string) => SECRET.some((re) => re.test(s));

export function loadObserved(root: string): ObservedFile {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, OBSERVED_FILE), "utf-8"));
    if (raw?.version === 1 && Array.isArray(raw.observations)) return { version: 1, observations: raw.observations.filter((o: unknown) => !validateObservation(o)) };
  } catch { /* none yet */ }
  return { version: 1, observations: [] };
}

export function saveObserved(root: string, file: ObservedFile): void {
  const p = path.join(root, OBSERVED_FILE);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(file, null, 2) + "\n");
  fs.renameSync(tmp, p);
}

export function validateObservation(o: any): string | null {
  if (!o || typeof o !== "object") return "not an object";
  if (typeof o.id !== "string" || !/^o\d{1,6}$/.test(o.id)) return "id must be o<n>";
  for (const k of ["fact", "command", "result"] as const) {
    if (typeof o[k] !== "string" || !o[k].trim()) return `${k} is required`;
    if (o[k].length > LIMITS[k]) return `${k} is longer than ${LIMITS[k]} characters`;
    if (/[\r\n]/.test(o[k])) return `${k} must be one line`;
  }
  if (typeof o.at !== "string" || Number.isNaN(Date.parse(o.at))) return "at must be a date";
  if (typeof o.lifetimeHours !== "number" || !(o.lifetimeHours > 0) || o.lifetimeHours > MAX_LIFETIME_HOURS) return `lifetime must be between an hour and ${MAX_LIFETIME_HOURS / 24} days`;
  if (o.about !== undefined && (typeof o.about !== "string" || !o.about.trim() || o.about.length > LIMITS.about)) return "about must be a short id";
  if (o.by !== "human" && o.by !== "agent") return "by must be human or agent";
  return null;
}

/** "7d", "12h", "30d" → hours. */
export function parseLifetime(s: string | undefined): number | null {
  if (s === undefined) return DEFAULT_LIFETIME_HOURS;
  const m = /^(\d{1,4})\s*(h|d|w)$/.exec(s.trim());
  if (!m) return null;
  return Number(m[1]) * (m[2] === "h" ? 1 : m[2] === "d" ? 24 : 24 * 7);
}

export interface RecordInput { fact: string; command: string; result: string; lifetime?: string; about?: string; at?: string }

export function recordObservation(file: ObservedFile, input: RecordInput, who: { by: "human" | "agent"; via?: string }, now: Date = new Date()): { file: ObservedFile; observation: Observation } | { error: string } {
  for (const k of ["fact", "command", "result"] as const) {
    if (looksSecret(input[k] ?? "")) return { error: `the ${k} looks like it holds a credential; .vibegraph/observed.json is committed, so say what came back without it` };
  }
  const lifetimeHours = parseLifetime(input.lifetime);
  if (lifetimeHours === null) return { error: `lifetime "${input.lifetime}" is not a number of hours, days or weeks (12h, 7d, 2w)` };
  const at = input.at ?? now.toISOString();
  if (Date.parse(at) > now.getTime() + 60_000) return { error: "an observation cannot be dated in the future" };
  const next = 1 + Math.max(0, ...file.observations.map((o) => Number(o.id.slice(1)) || 0));
  const observation: Observation = {
    id: `o${next}`, fact: input.fact?.trim(), command: input.command?.trim(), result: input.result?.trim(), at, lifetimeHours,
    ...(input.about?.trim() ? { about: input.about.trim() } : {}), by: who.by, ...(who.via ? { via: who.via } : {}),
  };
  const bad = validateObservation(observation);
  if (bad) return { error: bad };
  return { file: { version: 1, observations: [...file.observations, observation] }, observation };
}

export function removeObservation(file: ObservedFile, id: string): ObservedFile | null {
  if (!file.observations.some((o) => o.id === id)) return null;
  return { ...file, observations: file.observations.filter((o) => o.id !== id) };
}

export interface ObservationAge { hours: number; old: boolean; words: string }

/** How old it is, and whether it is past its lifetime. */
export function ageOf(o: Observation, now: Date = new Date()): ObservationAge {
  const hours = Math.max(0, (now.getTime() - Date.parse(o.at)) / 3_600_000);
  const words = hours < 1 ? "under an hour ago" : hours < 48 ? `${Math.floor(hours)} hour${Math.floor(hours) === 1 ? "" : "s"} ago` : `${Math.floor(hours / 24)} days ago`;
  return { hours, old: hours > o.lifetimeHours, words };
}

const life = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? "" : "s"}` : `${h} hours`);

/** One line: the fact, what ran, what came back, when, and OLD past its lifetime. */
export function observationLine(o: Observation, now: Date = new Date()): string {
  const a = ageOf(o, now);
  const when = `${o.at.slice(0, 16).replace("T", " ")} UTC, ${a.words}`;
  return `${o.id} ${say("kind", "observed")}${a.old ? ` (${say("freshness", "old")}: past its ${life(o.lifetimeHours)} lifetime, not current)` : ""}: ${o.fact} — \`${o.command}\` → ${o.result} (${when}; by ${say("actor", o.by)}${o.about ? `; about ${o.about}` : ""})`;
}

export function formatObservedMd(file: ObservedFile, now: Date = new Date()): string {
  const out = ["# Live state, observed", "",
    "What a person or a session saw when it checked a running system: the command, what came back and when. Each is one check at one time. Past its lifetime it is OLD and says so; nothing here is read as current past that.", ""];
  if (!file.observations.length) return [...out, "No observations recorded (`vibegraph observe record \"<fact>\" --command \"<cmd>\" --result \"<what came back>\"`)."].join("\n") + "\n";
  const sorted = [...file.observations].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return [...out, ...sorted.map((o) => `- ${observationLine(o, now)}`)].join("\n") + "\n";
}

/** The newest current observation about each id. */
export function currentAbout(file: ObservedFile, now: Date = new Date()): Map<string, Observation> {
  const m = new Map<string, Observation>();
  for (const o of file.observations) {
    if (!o.about || ageOf(o, now).old) continue;
    const had = m.get(o.about);
    if (!had || Date.parse(o.at) > Date.parse(had.at)) m.set(o.about, o);
  }
  return m;
}

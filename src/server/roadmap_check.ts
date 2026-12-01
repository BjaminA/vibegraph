// THE ROADMAP, CHECKED BEFORE IT IS APPROVED (2026-10-26, from field use: a
// drafted roadmap for a new app was approved stage by stage with nothing to
// say which stage leaned on a tool no spec described, ran into a stated rule,
// claimed what no check could confirm, or which line of the description no
// stage built). Zero tokens. Every flag is read from what the project states
// (the plan, the rules, the software specs, the description) and what the
// code is (its files, functions, languages, declared configuration).
//
// Most flags are WORD-MATCH GUESSES and say so: a prompt to look, never a
// verdict (the plan's off-objective check is the precedent). Nothing here
// blocks; a person reads them before Approve.

import type { BuildPlan } from "../shared/protocol.ts";
import type { Plan } from "../shared/plan_types.ts";
import { objectiveWords } from "./plan_reconcile.ts";
import { buildableIds, stageArea } from "./stage_area.ts";
import { checkQuote, sourceSet, type Source } from "./sources.ts";
import { groundingWords } from "../shared/source_words.ts";

export type RoadmapCheck =
  | "language" | "spec" | "rule-conflict" | "checkable" | "consumed" | "existing"
  | "rules" | "data" | "question" | "needs" | "description" | "environment" | "builds" | "scope" | "grounding";

export interface RoadmapFlag { stage: string | null; check: RoadmapCheck; level: "warn" | "note"; text: string }

export interface RoadmapCheckInput {
  roadmap: Pick<BuildPlan, "description" | "items">;
  plan: Plan | null;
  /** every software spec: its tool, the package names it answers to, ratified or not */
  specs: Array<{ tool: string; packages: string[]; ratified: boolean }>;
  /** the stated rules (constraints and the plan's policies); `forbid` = a stack policy keeping a tool out */
  rules: Array<{ id: string; text: string; targets: string[]; forbid?: { tool: string; with?: string } }>;
  /** the third-party tools the code already uses */
  tools: string[];
  functions: Array<{ name: string; file: string }>;
  files: string[];
  /** source files per language label ("Python", "TypeScript", …) */
  languages: Record<string, number>;
  /** configuration names the project declares (.env.example, compose) */
  envDeclared: string[];
  /** 2026-10-27: the AGREED plan scope lines (plan_scope_store.ts) */
  scope?: Array<{ id: string; kind: "in" | "out" | "done-when" | "assumes"; text: string; plan?: string[] }>;
  /** 2026-10-27: what a stage's quote may come from NOW (the description, the agreed scope; project_sources.ts) */
  sources?: Source[];
}

export interface RoadmapCheckResult { flags: RoadmapFlag[]; summary: string[]; limits: string }

export const ROADMAP_CHECK_LIMITS = "Read from words, not meaning: a flag is a prompt to look, and silence is not a pass. The builder's own floor still checks what it writes.";

type Item = BuildPlan["items"][number];
const words = (s: string | null | undefined) => objectiveWords(s ?? "");
const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const names = (text: string, term: string) => new RegExp(`(^|[^a-z0-9])${esc(term.toLowerCase())}([^a-z0-9]|$)`).test(text.toLowerCase());
const quote = (s: string, n = 90) => `"${s.length > n ? `${s.slice(0, n - 1)}…` : s}"`;
const textOf = (it: Item) => `${it.capability} ${it.groundedIn ?? ""}`;

const OTHER_LANGUAGES = ["typescript", "javascript", "react", "react native", "react-native", "expo", "swift", "swiftui", "kotlin", "android", "ios", "node", "node.js", "next.js", "nextjs", "vue", "svelte", "golang", "rust", "java", "bash", "shell script", "c++"];

function language(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  const total = Object.values(i.languages).reduce((a, b) => a + b, 0);
  const noPython = total > 0 && !i.languages.Python;
  if (noPython) {
    const said = Object.entries(i.languages).sort((a, b) => b[1] - a[1]).map(([l, n]) => `${n} ${l}`).join(", ");
    out.push({ stage: null, check: "language", level: "warn", text: `the roadmap builder writes Python only, and this project's code is ${said}: build its stages through the Agent Manager's Claude Code session ("Build with Claude Code" on a stage)` });
    return;
  }
  for (const it of i.roadmap.items) {
    const hit = OTHER_LANGUAGES.find((l) => names(it.capability, l));
    if (hit) out.push({ stage: it.id, check: "language", level: "warn", text: `names ${hit}: the roadmap builder writes Python only, so build this stage through the Agent Manager's Claude Code session` });
  }
}

function toolsNamed(i: RoadmapCheckInput, it: Item): string[] {
  const vocab = new Set<string>([...(i.plan?.stack ?? []).filter((t) => t.status !== "dropped").map((t) => t.tool), ...i.specs.map((s) => s.tool), ...i.tools]);
  return [...vocab].filter((t) => t.length >= 3 && names(textOf(it), t));
}

function spec(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  for (const it of i.roadmap.items) {
    for (const tool of toolsNamed(i, it)) {
      const s = i.specs.find((x) => x.tool === tool || x.packages.includes(tool));
      if (s?.ratified) continue;
      out.push({ stage: it.id, check: "spec", level: "note", text: s
        ? `names ${tool}, whose software spec is still a draft: what it can do is not checked until a person ratifies it`
        : `names ${tool}, which has no software spec: what it can and cannot do is not checked (vibegraph-knowledge software add ${tool})` });
    }
  }
}

function ruleConflict(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  for (const it of i.roadmap.items) {
    for (const r of i.rules) {
      if (!r.forbid || !names(textOf(it), r.forbid.tool)) continue;
      out.push({ stage: it.id, check: "rule-conflict", level: "warn", text: `names ${r.forbid.tool}, which rule ${r.id} keeps out: ${quote(r.text)}${r.forbid.with ? ` (use ${r.forbid.with})` : ""}` });
    }
  }
}

const VAGUE = ["robust", "seamless", "intuitive", "user-friendly", "scalable", "secure", "fast", "efficient", "performant", "reliable", "modern", "clean", "production-ready", "high-quality", "optimised", "optimized", "smooth", "beautiful", "easy"];
const COMPARE = /\b(byte[- ]identical|identical to|the same as|same output as|parity with|compatible with|equivalent to|matches the)\b/i;

function checkable(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  for (const it of i.roadmap.items) {
    const cmp = COMPARE.exec(it.capability);
    if (cmp) out.push({ stage: it.id, check: "checkable", level: "note", text: `claims "${cmp[1]}": a check needs what it is compared with to exist where the check runs; name it, or say how it is produced` });
    const vague = VAGUE.find((w) => names(it.capability, w));
    if (vague && !/\d/.test(it.capability)) out.push({ stage: it.id, check: "checkable", level: "note", text: `says "${vague}" with nothing a check can measure: name what a check would see (a number, an output, a state)` });
  }
}

const SURFACE = /\b(screens?|pages?|views?|endpoints?|routes?|api|commands?|cli|buttons?|forms?|reports?|notifications?|emails?|messages?|dashboards?|ui|tabs?|widgets?|menus?|files?|jobs?|scripts?|apps?|sign[- ]?in|log[- ]?in|onboarding)\b/i;

function consumed(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  const needed = new Set(i.roadmap.items.flatMap((it) => it.needs));
  const last = i.roadmap.items.at(-1)?.id;
  for (const it of i.roadmap.items) {
    if (needed.has(it.id) || it.id === last || SURFACE.test(it.capability)) continue;
    out.push({ stage: it.id, check: "consumed", level: "note", text: "no later stage needs it and it names nothing a person uses (a screen, an endpoint, a command, a report): what uses its output?" });
  }
}

const GENERIC = new Set(["main", "index", "init", "setup", "start", "run", "test", "tests", "handler", "default", "render", "update", "create", "delete", "load", "save", "config", "utils", "helpers"]);
const identifierLike = (n: string) => !GENERIC.has(n.toLowerCase()) && (n.includes("_") || /[a-z][A-Z]/.test(n) || n.length >= 9);

function existing(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  for (const it of i.roadmap.items) {
    const fns = i.functions.filter((f) => identifierLike(f.name) && new RegExp(`(^|[^A-Za-z0-9_])${esc(f.name)}([^A-Za-z0-9_]|$)`).test(it.capability)).slice(0, 3);
    const files = i.files.filter((f) => f.includes("/") || /\.\w+$/.test(f)).filter((f) => it.capability.includes(f)).slice(0, 3);
    if (fns.length || files.length) {
      const said = [...fns.map((f) => `${f.name} (${f.file})`), ...files].join(", ");
      out.push({ stage: it.id, check: "existing", level: "note", text: `names ${said}, which exists: this stage changes code already there; say what changes and what must stay as it is` });
    }
  }
}

function ruleMapping(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  for (const it of i.roadmap.items) {
    const w = words(textOf(it));
    const hits = i.rules.filter((r) => !r.forbid && (r.targets.some((t) => t.length >= 4 && names(textOf(it), t)) || shared(words(r.text), w).length >= 2)).slice(0, 3);
    if (hits.length) out.push({ stage: it.id, check: "rules", level: "note", text: `rules that may apply (a word-match guess): ${hits.map((r) => `${r.id} ${quote(r.text, 60)}`).join("; ")}` });
  }
}

const SENSITIVE = /\b(secrets?|tokens?|passwords?|credentials?|api keys?|private keys?|personal data|pii|payments?|card details|health|medical|locations?|contacts)\b/i;
const MOVES = /\b(sync(s|ing|ed)?|export(s|ing)?|upload(s|ing)?|shar(e|es|ing)|send(s|ing)?|cop(y|ies|ying)|migrat(e|es|ing)|back(s)? up|backup|replicat(e|es|ing)|forward(s|ing)?|mov(e|es|ing)|publish(es|ing)?)\b/i;

function dataSafety(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  const secretStores = (i.plan?.stores ?? []).filter((s) => /secret|vault|keychain|credential|keystore/i.test(`${s.id} ${s.label ?? ""}`));
  for (const it of i.roadmap.items) {
    const what = [...new Set([...it.capability.matchAll(new RegExp(SENSITIVE.source, "gi"))].map((m) => m[0].toLowerCase()))];
    const move = MOVES.exec(it.capability);
    const store = secretStores.find((s) => names(it.capability, s.id) || (s.label && names(it.capability, s.label)));
    if (move && store) {
      out.push({ stage: it.id, check: "data", level: "warn", text: `moves data out of ${store.label ?? store.id} ("${move[0]}"), which holds secrets: say what may leave it, and where to` });
      continue;
    }
    if (!what.length || !move) continue;
    const covered = i.rules.some((r) => what.some((w) => r.text.toLowerCase().includes(w.replace(/s$/, ""))));
    if (!covered) out.push({ stage: it.id, check: "data", level: "warn", text: `moves ${what.join(" and ")} ("${move[0]}") and no stated rule names it: say where it may go and who may read it` });
  }
}

function questions(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  const open = (i.plan?.open ?? []).filter((q) => !q.text.startsWith("Proposed objective:") && !/^What is this project for\?/.test(q.text));
  for (const it of i.roadmap.items) {
    const w = words(textOf(it));
    for (const q of open) {
      const qw = words(q.text);
      if (shared(qw, w).length >= Math.min(2, qw.size)) out.push({ stage: it.id, check: "question", level: "note", text: `may rest on the open question ${q.id} (a word-match guess): ${quote(q.text)}` });
    }
  }
}

function needs(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  const byId = new Map(i.roadmap.items.map((it) => [it.id, it]));
  for (const it of i.roadmap.items) {
    for (const n of it.needs) {
      const dep = byId.get(n);
      if (!dep || shared(words(textOf(it)), words(textOf(dep))).length || names(it.capability, n)) continue;
      out.push({ stage: it.id, check: "needs", level: "note", text: `needs ${n} (${quote(dep.capability, 60)}), and neither names what passes between them: say what this stage uses from it` });
    }
  }
}

/** 2026-10-27 (PLAN-M-PLANFLOW C3): what each stage says it builds. Not a
 *  word match: read from the stage's ids and the plan. */
function builds(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  const ids = buildableIds(i.plan);
  if (!ids.size) return;
  for (const it of i.roadmap.items) {
    const b = it.builds ?? [];
    if (!b.length) {
      out.push({ stage: it.id, check: "builds", level: "note", text: "says nothing about what it builds: the map cannot place it, and a run of it cannot be checked against an area" });
      continue;
    }
    const area = stageArea(b, i.plan);
    if (area.unknown.length) out.push({ stage: it.id, check: "builds", level: "warn", text: `builds ${area.unknown.join(", ")}, which the plan does not hold (dropped or renamed)` });
    if (!area.paths.length && area.unplaced.length) out.push({ stage: it.id, check: "builds", level: "note", text: `builds ${area.unplaced.join(", ")}, and none says where its code lives: give the planned process an \`at\` folder so a run of it can be checked` });
  }
}

/** 2026-10-27 (PLAN-M-PLANFLOW C1): the roadmap against the agreed plan scope.
 *  A stage building what an OUT line names is read from ids; whether an IN or
 *  DONE WHEN line is reached is a word-match guess and says so. */
function scope(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  const lines = i.scope ?? [];
  if (!lines.length) return;
  for (const o of lines.filter((l) => l.kind === "out" && l.plan?.length)) {
    for (const it of i.roadmap.items) {
      const hit = (it.builds ?? []).filter((b) => o.plan!.includes(b));
      if (hit.length) out.push({ stage: it.id, check: "scope", level: "warn", text: `builds ${hit.join(", ")}, which the agreed plan scope puts out of scope (${o.id}: ${quote(o.text, 80)})` });
    }
  }
  for (const l of lines.filter((x) => x.kind === "in" || x.kind === "done-when")) {
    const lw = words(l.text);
    const reached = i.roadmap.items.some((it) => (l.plan ?? []).some((p) => (it.builds ?? []).includes(p)) || shared(lw, words(textOf(it))).length >= Math.min(2, lw.size));
    if (!reached) out.push({ stage: null, check: "scope", level: "note", text: `no stage seems to ${l.kind === "in" ? "build" : "reach"} the agreed ${l.kind === "in" ? "IN" : "DONE WHEN"} line ${l.id} ${quote(l.text, 100)} (a word-match guess)` });
  }
}

/** 2026-10-27 (PLAN-M-PLANFLOW C2): a stage's quote, against what it may rest
 *  on now. A quote that is in none of them rested on a line that changed or
 *  went (a scope line dropped, the description rewritten). */
function grounding(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  if (!i.sources?.length) return;
  const now = sourceSet(i.sources);
  for (const it of i.roadmap.items) {
    if (it.groundedIn == null) continue;
    if (checkQuote(now, it.groundedIn, { min: 1 }).ok) continue;
    out.push({ stage: it.id, check: "grounding", level: "warn", text: `its quote ${quote(it.groundedIn, 80)} is no longer in ${groundingWords(it.groundedBy)}: what it rested on changed; ask for the stage again or say why it stands` });
  }
}

function description(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  const sentences = i.roadmap.description.split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter((s) => words(s).size >= 2);
  // a sentence an agreed OUT line answers is out of scope, said: not a gap
  const outs = (i.scope ?? []).filter((l) => l.kind === "out").map((l) => words(l.text));
  for (const s of sentences) {
    const sw = words(s);
    if (outs.some((ow) => shared(sw, ow).length >= Math.min(2, sw.size))) continue;
    const hit = i.roadmap.items.some((it) => (it.groundedIn && (s.includes(it.groundedIn) || it.groundedIn.includes(s)))
      || shared(sw, words(textOf(it))).length >= Math.min(2, sw.size));
    if (!hit) out.push({ stage: null, check: "description", level: "note", text: `no stage builds ${quote(s, 120)}: add a stage, or say it is out of scope` });
  }
}

const NEEDS: Array<{ re: RegExp; needs: string; env?: RegExp }> = [
  { re: /\b(ios|iphone|ipad|swift|swiftui|xcode|app store|testflight)\b/i, needs: "Xcode on a Mac and an Apple developer account" },
  { re: /\b(android|kotlin|play store|gradle)\b/i, needs: "the Android SDK and a Google Play developer account" },
  { re: /\b(expo|eas build)\b/i, needs: "an Expo account for builds", env: /EXPO/ },
  { re: /\bstripe\b/i, needs: "a Stripe account and its secret key", env: /^STRIPE/ },
  { re: /\b(aws|s3|lambda|dynamodb)\b/i, needs: "AWS credentials", env: /^AWS_/ },
  { re: /\bfirebase\b/i, needs: "a Firebase project and its keys", env: /FIREBASE/ },
  { re: /\bsupabase\b/i, needs: "a Supabase project and its keys", env: /SUPABASE/ },
  { re: /\b(openai|gpt-?\d)/i, needs: "an OpenAI API key", env: /OPENAI/ },
  { re: /\b(anthropic|claude api)\b/i, needs: "an Anthropic API key", env: /ANTHROPIC/ },
  { re: /\btwilio\b/i, needs: "a Twilio account", env: /TWILIO/ },
  { re: /\b(sendgrid|mailgun|postmark|amazon ses)\b/i, needs: "an email-sending account and key", env: /SENDGRID|MAILGUN|POSTMARK|SES_/ },
  { re: /\b(postgres|postgresql)\b/i, needs: "a Postgres server", env: /DATABASE_URL|^PG|POSTGRES/ },
  { re: /\bredis\b/i, needs: "a Redis server", env: /REDIS/ },
  { re: /\bdocker\b/i, needs: "Docker where it is built" },
  { re: /\b(push notifications?|apns|fcm)\b/i, needs: "push credentials (an APNs key, an FCM project)", env: /APNS|FCM/ },
  { re: /\b(oauth|google sign[- ]?in|sign in with apple)\b/i, needs: "an OAuth client registered with the provider", env: /CLIENT_ID|OAUTH/ },
];

function environment(i: RoadmapCheckInput, out: RoadmapFlag[]): void {
  for (const it of i.roadmap.items) {
    for (const n of NEEDS) {
      if (!n.re.test(it.capability)) continue;
      const undeclared = n.env && !i.envDeclared.some((e) => n.env!.test(e));
      out.push({ stage: it.id, check: "environment", level: "note", text: `needs ${n.needs}${undeclared ? "; nothing in the project declares it yet (.env.example, compose)" : ""}` });
    }
  }
}

const LABEL: Record<RoadmapCheck, string> = {
  language: "language", spec: "no ratified spec", "rule-conflict": "against a rule", checkable: "hard to check",
  consumed: "output unused", existing: "changes existing code", rules: "rules apply", data: "data safety",
  question: "open question", needs: "unexplained dependency", description: "description not covered", environment: "accounts and tools",
  builds: "what it builds", scope: "against the plan scope", grounding: "its quote's source changed",
};

/** Every check over one roadmap, then a summary: per check, how many flags and stages. */
export function checkRoadmap(i: RoadmapCheckInput): RoadmapCheckResult {
  const flags: RoadmapFlag[] = [];
  for (const run of [language, spec, ruleConflict, checkable, consumed, existing, ruleMapping, dataSafety, questions, needs, builds, scope, grounding, description, environment]) run(i, flags);
  const by = new Map<RoadmapCheck, RoadmapFlag[]>();
  for (const f of flags) by.set(f.check, [...(by.get(f.check) ?? []), f]);
  const warns = flags.filter((f) => f.level === "warn").length;
  const stages = new Set(flags.filter((f) => f.stage).map((f) => f.stage)).size;
  const summary = flags.length
    ? [`${warns} warning${warns === 1 ? "" : "s"} and ${flags.length - warns} note${flags.length - warns === 1 ? "" : "s"} on ${stages} of ${i.roadmap.items.length} stages`,
      ...[...by].map(([k, fs]) => `${LABEL[k]}: ${fs.length}`)]
    : [`nothing flagged on ${i.roadmap.items.length} stages`];
  return { flags, summary, limits: ROADMAP_CHECK_LIMITS };
}

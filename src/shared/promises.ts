// PROMISES (2026-12-15): what the person at the other end must end up with.
// A rule limits which code may connect to which; most real fixes break no
// connection (paper section 5.4: 105 of 120), so no rule can name them. A
// promise can. The method was first written for one project at a time, and the
// parts that repeated are here: four ways to fail a person, five kinds of
// promise, and the questions VibeGraph's own facts raise about one entry point.
// What a project is FOR stays the project's: its intent and its promises are
// data (.vibegraph/promises.json), and only a person confirms one.
import type { ThreadContract, ContractExternal } from "../server/thread_contract.ts";

/** The four ways to fail a person. `other` is allowed, and reported as a gap. */
export const HARMS = {
  wrong: "told something that is not true",
  lost: "lost work, money or data, or paid for nothing",
  stuck: "left with no answer and no next step",
  exposed: "seen, or acted for, by someone who should not",
  other: "none of the four",
} as const;
export type Harm = keyof typeof HARMS;

/** What kind of thing the promise holds. */
export const KINDS = {
  order: "one step must come before another",
  completeness: "every step or item is there, or its absence is said",
  value: "a number, unit, sign, date or limit is right",
  condition: "it happens only when it should, and always when it should",
  meaning: "the result is what the words on the screen say it is",
} as const;
export type Kind = keyof typeof KINDS;

export interface Promise_ {
  id: string;
  /** What one kind of person does with the product: the level a request is routed to (promise_route.ts). */
  group?: string | null;
  entry: string | null;
  kind: string;
  harm: Harm | null;
  text: string;
  wrong: string | null;
  where: string[];
  origin: "regression" | "forward" | "unclear";
  decision: "proposed" | "confirmed";
  by?: "human" | "agent";
  source?: { ref: string; quote: string } | null;
}
export interface PromiseFile { version: string; intent: string | null; promises: Promise_[] }

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Read either shape: this one, or a `direction-truth/directions.json` written
 *  before VibeGraph had the command (threads, each with its directions). */
export function readPromises(raw: unknown): PromiseFile {
  const d = (raw ?? {}) as Record<string, any>;
  const rows: Array<[any, any]> = Array.isArray(d.promises) ? d.promises.map((p: any) => [p, null])
    : Array.isArray(d.threads) ? d.threads.flatMap((t: any) => (t?.directions ?? []).map((p: any) => [p, t])) : [];
  const seen = new Set<string>();
  const promises = rows.map(([p, t]) => {
    const id = str(p?.id), text = str(p?.text);
    if (!id || !text) throw new Error(`a promise has no ${id ? "text" : "id"}${id ? ` (${id})` : ""}`);
    if (seen.has(id)) throw new Error(`two promises have the id ${id}`);
    seen.add(id);
    return {
      id, text, group: str(p.group) ?? str(t?.name), entry: str(p.entry) ?? str(t?.entry), kind: str(p.kind) ?? "meaning",
      harm: p.harm in HARMS ? p.harm : null,
      wrong: str(p.wrong) ?? str(p.failure?.wrongResult),
      where: Array.isArray(p.where) ? p.where.filter((w: unknown) => typeof w === "string") : [],
      origin: ["regression", "forward"].includes(p.origin) ? p.origin : "unclear",
      decision: p.decision === "confirmed" ? "confirmed" : "proposed",
      ...(p.by ? { by: p.by } : {}), ...(p.source ? { source: p.source } : {}),
    } as Promise_;
  });
  return { version: "1", intent: str(d.intent) ?? str(d.intent?.text), promises };
}

const fileOf = (ref: string | null) => (ref ?? "").replace(/:.*$/, "");

/** The promises about these entry points or files. `direct` names the file
 *  itself; `through` is made by an entry point that runs it. */
export function promisesFor(all: Promise_[], files: string[], entries: string[]): Array<Promise_ & { via: "direct" | "through" }> {
  const out: Array<Promise_ & { via: "direct" | "through" }> = [];
  for (const p of all) {
    if (files.includes(fileOf(p.entry)) || p.where.some((w) => files.includes(fileOf(w)))) out.push({ ...p, via: "direct" });
    else if (p.entry && entries.includes(p.entry)) out.push({ ...p, via: "through" });
  }
  return out.sort((a, b) => Number(b.via === "direct") - Number(a.via === "direct"));
}

export interface Question { harm: Harm; kind: Kind; ask: string; because: string[] }

// Opening a connection, finding a program or waiting for it: the call it serves raises the question.
const PLUMBING = /(?:^|\.)(connect|close|commit|rollback|cursor|disconnect|end|release|which|wait)$/i;
const SENDS = /(?:^|\.)(post|put|patch|delete|send\w*|publish|create|charge|refund)$/i;
// Finding a path, a date or a setting, or making a folder: nothing a person is owed rests on it.
const TRIVIAL = /(?:^|[./])(mkdir|mkdirs|makedirs|mkdirSync|exists|existsSync|is_?file|is_?dir|l?stat|l?statSync|access|accessSync|glob|rglob|iterdir|listdir|scandir|readdir|readdirSync|resolve|dirname|basename|realpath|readlink|pwd|cd|date|sleep|echo|printf|test|true|grep|egrep|sed|awk|cut|tr|head|tail|sort|uniq|wc|seq|command|Session)$/;
// An order, a payment, a message or a paid model call is usually made through an
// object whose type the code does not say, so no effect is known. Its name is
// enough to ASK about it, and the question says it was read by name.
const ACTS = /(?:^|\.)(?:(?:submit|place|cancel|replace|close|create|send)_?(?:all_?)?(?:orders?|positions?|payments?|trades?)|(?:submit|cancel)_[a-z]\w*|liquidate|charge|refund|pay|pay_?out|transfer|withdraw|notify|send|send_?(?:e?mail|message|sms|text|alert|notification|photo|document)s?|publish)$/i;
const PAID = /(?:^|\.)(?:messages|completions|responses|embeddings|images)\.(?:create|parse|generate|stream)$/i;
const REPLIES = /^(?:res|resp|response|reply|self|ws|sock|socket|conn)\.send$/i; // answers whoever asked
const effectOf = (x: ContractExternal) => x.effectKind ?? x.effectFromRole ?? null;
const isAct = (x: ContractExternal) => (ACTS.test(x.label) && !REPLIES.test(x.label)) || PAID.test(x.label);

const HOUSEKEEPING = /^(log|logger|logged|warn|debug|print|sleep|cls|super|clock|now|now_fn)$/;

/** What the facts stop at. `chosen`: the code runs something it picks while
 *  running (`fn(args)`), so everything behind it is out of sight. `untyped`:
 *  a method this project defines, called on an object whose type the code does
 *  not say. A library's methods (`.mean()`), and one-word names every list and
 *  dict has too (`.get`), are left out: they would bury the rest. */
export function blindSpots(c: Pick<ThreadContract, "externals">, opts: {
  at: (x: ContractExternal) => string;
  ours: (method: string) => boolean;
}): { chosen: string[]; untyped: string[]; methods: string[] } {
  const open = c.externals.filter((x) => x.kind !== "external" && !effectOf(x) && !isAct(x) && x.tool?.how !== "local-literal" && x.tool?.how !== "builtin");
  const last = (x: ContractExternal) => x.label.slice(x.label.lastIndexOf(".") + 1);
  const uniq = (xs: string[]) => [...new Set(xs)];
  const twoWords = (m: string) => /[a-z0-9](_[a-z0-9]|[A-Z])/.test(m);
  const untyped = [...new Map(open.filter((x) => x.label.includes(".") && twoWords(last(x)) && opts.ours(last(x))).map((x) => [x.label, x])).values()];
  return {
    chosen: uniq(open.filter((x) => /^[A-Za-z_$][\w$]*$/.test(x.label) && !HOUSEKEEPING.test(x.label)).map(opts.at)),
    untyped: uniq(untyped.map(opts.at)),
    methods: uniq(untyped.map(last)),
  };
}

/** The questions ONE entry point's facts raise: at most one per way to fail,
 *  each naming the calls it comes from. Zero tokens. A question is never an
 *  answer: what the person should get is for a person to say. */
export function questionsFor(c: Pick<ThreadContract, "externals" | "interface">, opts: {
  asked: boolean; // a request from outside starts it (a route, page or tool)
  at?: (x: ContractExternal) => string;
}): Question[] {
  const at = opts.at ?? ((x) => (x.file ? `${x.label} in ${x.file}` : x.label));
  const uniq = (xs: ContractExternal[]) => [...new Map(xs.map((x) => [at(x), x])).values()];
  const acts = uniq(c.externals.filter(isAct));
  const real = uniq(c.externals.filter((x) => effectOf(x) && !isAct(x) && !PLUMBING.test(x.label) && !TRIVIAL.test(x.label)));
  const away = acts.concat(real.filter((x) => ["http", "subprocess"].includes(effectOf(x)!)));
  const changes = acts.concat(real.filter((x) => x.effectOp === "write" || x.effectOp === "delete" || (effectOf(x) === "http" && SENDS.test(x.label))));
  const reads = real.filter((x) => x.effectOp === "read");
  const stored = real.filter((x) => ["db", "fs"].includes(effectOf(x)!) && x.effectOp);
  const say = (x: ContractExternal) => `${at(x)}${effectOf(x) ? "" : " [read by its name]"}`;
  const names = (xs: ContractExternal[]) => xs.slice(0, 4).map(say).concat(xs.length > 4 ? [`and ${xs.length - 4} more`] : []);
  const out: Question[] = [];
  if (changes.length > 1) {
    out.push({ harm: "lost", kind: "order", because: names(changes),
      ask: `It changes things in ${changes.length} places. If it stops between two of them, what is the person left with, and who puts it right?` });
  } else if (changes.length === 1) {
    out.push({ harm: "lost", kind: "condition", because: names(changes),
      ask: "If this change fails, or runs twice, what has the person lost or got twice, and how do they know?" });
  }
  if (away.length) {
    out.push({ harm: "stuck", kind: "completeness", because: names(away),
      ask: "If this does not answer, or answers with an error, what does the person see, and what can they do next?" });
  }
  if (opts.asked && stored.length) {
    out.push({ harm: "exposed", kind: "condition", because: names(stored),
      ask: "Whose data is this, and what stops another person's request from reaching it?" });
  }
  if (reads.length || (away.length && !changes.length)) {
    out.push({ harm: "wrong", kind: "value", because: names(reads.length ? reads : away),
      ask: "What must be true of what comes back (units, sign, age, whose it is), and what is shown when it is missing?" });
  }
  return out;
}

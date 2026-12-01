// `constraints waive|unwaive` (2026-10-23): a stated rule waived at ONE site,
// with the person's reason, bound to a test that pins the behaviour the
// waiver relies on (src/server/rule_waivers.ts). The site must be one the
// rule names as an offender today, so a waiver never covers a site it was not
// written for. Waiving is a person's step (actor.mjs); taking a waiver away
// makes the rule stricter, so anyone may.
import { loadConstraints, saveConstraints } from "../../src/server/constraint_store.ts";
import { checkStatedRules } from "../../src/server/constraint_report.ts";
import { pinFor } from "../../src/server/rule_waivers.ts";
import { personName } from "../../src/server/person.ts";
import { loadEnvelope } from "../quality_check.mjs";

export const WAIVE_SUBS = ["waive", "unwaive"];

const list = (v) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

/** The rule's offenders today, waived ones included (the waiver being replaced may cover one). */
function offendersNow(root, c, pipeline) {
  const { absRoot, envelope } = loadEnvelope(root, undefined, pipeline ?? {}, { cache: true });
  const report = checkStatedRules({ envelope, root: absRoot, constraints: [c] });
  return [...new Set(report.results.flatMap((r) => [...r.offenders, ...(r.waived ?? []).map((w) => w.at)]))];
}

/** @returns {{ lines: string[], messages: string[], exitCode: number }} */
export function runRuleWaive({ root, sub, id, values, pipeline }) {
  const lines = [], messages = [];
  if (!id) return { lines, messages: [`${sub} needs a rule id (see \`constraints list\`)`], exitCode: 2 };
  if (!values.at) return { lines, messages: [`${sub} needs --at <offender>, as \`check\` prints it (file:node)`], exitCode: 2 };
  const all = loadConstraints(root);
  const c = all.find((x) => x.id === id);
  if (!c) return { lines, messages: [`no constraint ${id}`], exitCode: 1 };
  const now = new Date().toISOString();
  const who = personName(root);
  if (sub === "unwaive") {
    const before = c.waivers ?? [];
    const kept = before.filter((w) => w.at !== values.at);
    if (kept.length === before.length) return { lines, messages: [`${id} has no waiver at ${values.at}`], exitCode: 1 };
    c.waivers = kept.length ? kept : undefined;
    c.changes = [...(c.changes ?? []), { at: now, by: "human", who, field: "waivers", before: values.at, after: null, ...(values.why ? { why: values.why } : {}) }];
    saveConstraints(root, all);
    lines.push(`${id} is no longer waived at ${values.at}: \`check\` reports it again`);
    return { lines, messages, exitCode: 0 };
  }
  if (!values.reason || values.reason.trim().length < 12) return { lines, messages: ["refused: --reason wants the person's reason in a sentence: why this site may break the rule"], exitCode: 2 };
  if (!values.test) return { lines, messages: ["refused: --test <file> names the test that pins the behaviour the waiver relies on"], exitCode: 2 };
  const offenders = offendersNow(root, c, pipeline);
  if (!offenders.includes(values.at)) {
    return { lines, messages: [`refused: ${values.at} is not an offender of ${id} today${offenders.length ? ` (its offenders: ${offenders.slice(0, 8).join(", ")}${offenders.length > 8 ? ", …" : ""})` : " (it has none)"}`], exitCode: 1 };
  }
  const p = pinFor(root, values.test, list(values.dep));
  if ("error" in p) return { lines, messages: [`refused: ${p.error}`], exitCode: 2 };
  const waiver = { at: values.at, reason: values.reason.trim(), test: values.test, pin: p.pin, by: who, on: now };
  c.waivers = [...(c.waivers ?? []).filter((w) => w.at !== values.at), waiver];
  c.changes = [...(c.changes ?? []), { at: now, by: "human", who, field: "waivers", before: null, after: waiver }];
  saveConstraints(root, all);
  const deps = Object.entries(p.pin.deps ?? {}).map(([d, v]) => `${d} ${v}`);
  lines.push(`${id} waived at ${values.at}: ${waiver.reason}`,
    `    pinned by ${values.test}${deps.length ? ` and ${deps.join(", ")}` : ""}: when ${deps.length ? "either" : "it"} changes, \`check\` reports the site again until it is re-confirmed`);
  return { lines, messages, exitCode: 0 };
}

/** The waivers in `constraints show` / `list`. */
export function waiverLines(c) {
  return (c.waivers ?? []).map((w) => `    waived at ${w.at}: ${w.reason} (pinned by ${w.test}${Object.keys(w.pin.deps ?? {}).length ? ` + ${Object.entries(w.pin.deps).map(([d, v]) => `${d} ${v}`).join(", ")}` : ""}; ${w.by}, ${w.on.slice(0, 10)})`);
}

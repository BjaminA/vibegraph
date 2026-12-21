// `promise` (2026-12-15): what the person at the other end must end up with
// (src/shared/promises.ts). `ask` turns VibeGraph's facts about an entry point
// into questions before anything has broken; `match` records, before a fix,
// whether a promise already named the bug, so the project finds out whether
// its promises work. Zero tokens, nothing run, nothing blocked.
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { loadEnvelope } from "../quality_check.mjs";
import { threadContexts } from "../thread_context.mjs";
import { lookupEntry } from "../../src/shared/entry_lookup.ts";
import { importGraph } from "../../src/server/import_graph.ts";
import { HARMS, KINDS, blindSpots, promisesFor, questionsFor, readPromises } from "../../src/shared/promises.ts";
import { isTestFile } from "../../src/shared/path_match.ts";
import { confirmedPromises, ticketPromises } from "../../src/server/promise_ticket.ts";
import { actorOf } from "./actor.mjs";
import { autonomousMode, whoDecidesText } from "../../src/server/autonomy.ts";
import { pipelineHere } from "./pipeline.mjs";
import { MAX_PICKED, WIDE, briefText, gapsText, pickText, rulingsText } from "./promise_pick.mjs";

export const PROMISE_USAGE = `promise [list] [--for <file>]     what people must end up with, and which promises a file can break
  promise ask <file | entry id>           the questions this code's own facts raise: what could a person be told wrongly,
                                  lose, be left stuck by, or have exposed (zero tokens; a question is never an answer)
  promise add --text "…" --wrong "…" --kind <${Object.keys(KINDS).join("|")}> --harm <${Object.keys(HARMS).join("|")}>
          [--entry <entry id>] [--where <file>] [--from-bug] [--quote "…" --ref <file:line>]     proposed until a person confirms
  promise intent "…" | confirm <id> | drop <id>      a person's steps
  promise gaps                            what people start that no promise names, by folder
  promise rulings <id | "words">          decisions this project wrote down about the same thing, to read against a promise
  promise wide                            how to write one the next bug cannot step round
  promise pick [--feature]                one line each, to choose the few that a bug breaks, or that a feature could
  promise ticket "<request>" | --file <f>  the request with the promises of the part it is about written into it, to hand to a
                                  session (measured: built in 10 of 16 there, 1 to 4 of 16 by a hook); --section prints the section alone
  promise owes <id>[,<id>]                before a feature is built: what it must still make true, and the decisions to read first
  promise match --bug "…" --verdict named|near|missed [--promise <id>[,<id>]]     before the fix; never rewritten.
                                  Prints what the fix must make true, and the decisions to read first
  promise close --id <id> --commit <sha> --siblings <n>                    after it
  promise report                          how many bugs a promise had already named`;

const OWN = join(".vibegraph", "promises.json");
const EARLIER = join("direction-truth", "directions.json");
const bad = (text) => ({ exitCode: 2, text: `promise: ${text}\n` });
const ok = (text) => ({ exitCode: 0, text: `${text}\n` });

/** Where this project's promises are: its own file, or one written before the command. */
function open(root) {
  for (const [rel, ledger, own] of [[OWN, join(".vibegraph", "promise-ledger.jsonl"), true], [EARLIER, join("direction-truth", "fix-ledger.jsonl"), false]]) {
    const path = join(root, rel);
    if (!existsSync(path)) continue;
    const raw = readFileSync(path, "utf8");
    try { return { path, rel, own, raw, ledger: join(root, ledger), ...readPromises(JSON.parse(raw)) }; }
    catch (e) { throw new Error(`${rel} cannot be read: ${e.message}`); }
  }
  return { path: join(root, OWN), rel: OWN, own: true, raw: "", ledger: join(root, ".vibegraph", "promise-ledger.jsonl"), version: "1", intent: null, promises: [] };
}
function save(f) {
  mkdirSync(dirname(f.path), { recursive: true });
  const tmp = `${f.path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ version: "1", intent: f.intent, promises: f.promises }, null, 2)}\n`);
  renameSync(tmp, f.path);
}
const ledgerOf = (f) => (existsSync(f.ledger) ? readFileSync(f.ledger, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
function append(f, entry) {
  mkdirSync(dirname(f.ledger), { recursive: true });
  appendFileSync(f.ledger, `${JSON.stringify(entry)}\n`);
  return ok(JSON.stringify(entry));
}
function head(root) {
  try { return execFileSync("git", ["-C", root, "rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return null; }
}

const FLAGS = new Set(["from-bug", "feature", "section"]);
function parse(args) {
  const o = {}, pos = [];
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith("--")) { pos.push(args[i]); continue; }
    const name = args[i].slice(2);
    if (FLAGS.has(name)) { o[name] = true; continue; }
    if (args[i + 1] === undefined || args[i + 1].startsWith("--")) throw new Error(`--${name} needs a value`);
    o[name] = args[++i];
  }
  return { o, pos };
}
const relFile = (root, f) => relative(root, isAbsolute(f) ? f : resolve(root, f)).split("\\").join("/");
const line = (p) => `${p.id}  ${p.text}${p.decision === "confirmed" ? "" : "  (proposed)"}\n      ${[p.harm && `fails as: ${HARMS[p.harm]}`, p.wrong && `broken looks like: ${p.wrong}`].filter(Boolean).join(". ")}`;

/** The entry points a name reaches: one id, or every non-test one that runs a file. */
function entriesFor(env, root, given) {
  const file = relFile(root, given);
  const tests = new Set(env.entryPoints.filter((e) => e.kind === "test").map((e) => e.id));
  if (env.files[file]) {
    const ids = env.threads.filter((t) => t.entryPointId && !tests.has(t.entryPointId) && (t.filesReached ?? []).includes(file)).map((t) => t.entryPointId);
    return { file, ids: ids.sort((a, b) => Number(b.startsWith(`${file}:`)) - Number(a.startsWith(`${file}:`)) || a.localeCompare(b)) };
  }
  const found = lookupEntry(env.threads.map((t) => t.entryPointId).filter(Boolean), given);
  return found.id ? { file: null, ids: [found.id] } : { file: null, ids: [], near: found.near };
}
const MAX_ASKED = 3;
// what a person or a timetable starts comes before a function other code may call
const rankOf = (r) => (r.e?.kind === "route" ? 0 : r.e?.kind === "public_api" ? 2 : 1);

/** Method name → the non-test files whose classes define it. */
function methodsOf(env) {
  const out = new Map();
  for (const [file, ir] of Object.entries(env.files)) {
    if (isTestFile(file)) continue;
    for (const n of Array.isArray(ir.nodes) ? ir.nodes : []) {
      const m = n.type === "function_def" ? /\.class\/([^/]+)\.fn(?:@\d+)?$/.exec(n.id)?.[1] : null;
      if (m) out.set(m, [...(out.get(m) ?? []), file]);
    }
  }
  return out;
}
/** Files these ones import that start work of their own which the threads asked
 *  about never reach: where to ask next when the facts stop short. */
function askNext(env, root, files, ids, extra = []) {
  const reached = new Set(env.threads.filter((t) => ids.includes(t.entryPointId)).flatMap((t) => t.filesReached ?? []));
  const near = new Set(importGraph(env.files).filter((e) => e.to && files.includes(e.from) && !reached.has(e.to)).map((e) => e.to));
  for (const x of extra) if (!reached.has(x)) near.add(x);
  const starts = env.entryPoints.filter((e) => e.kind !== "test" && near.has(e.id.slice(0, e.id.lastIndexOf(":")))).map((e) => e.id);
  if (!starts.length) return [];
  const ctx = threadContexts(env, root, [], { only: new Set(starts) });
  const found = new Map();
  for (const id of starts) {
    const c = ctx.byEntry.get(id)?.contract, file = id.slice(0, id.lastIndexOf(":"));
    const n = c ? questionsFor(c, { asked: false }).length : 0;
    if (n) found.set(file, Math.max(n, found.get(file) ?? 0));
  }
  return [...found].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([file]) => file);
}
const some = (xs, n) => xs.slice(0, n).join(", ") + (xs.length > n ? `, and ${xs.length - n} more` : "");

function ask(root, f, given) {
  const { envelope: env } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
  const { file, ids, near } = entriesFor(env, root, given);
  if (!ids.length) {
    return file ? ok(`No entry point VibeGraph found runs ${file}, so it has no questions about it. That is not proof that nobody depends on it.`)
      : { exitCode: 1, text: `No file or entry point named ${given}.${near?.length ? ` Did you mean: ${near.join(", ")}?` : ""}\n` };
  }
  const kindOf = new Map(env.entryPoints.map((e) => [e.id, e]));
  const ctx = threadContexts(env, root, [], { only: new Set(ids) });
  const at = (x) => {
    const n = x.file && x.irNodeId ? [env.files[x.file]?.nodes ?? []].flatMap((ns) => (Array.isArray(ns) ? ns : Object.values(ns))).find((k) => k.id === x.irNodeId) : null;
    const l = n?.position?.line ?? n?.line ?? n?.lineno;
    return `${x.label}${x.file ? ` (${x.file}${l ? `:${l}` : ""})` : ""}`;
  };
  const methods = methodsOf(env);
  const rows = ids.map((id) => {
    const e = kindOf.get(id), c = ctx.byEntry.get(id)?.contract;
    return { id, e, qs: c ? questionsFor(c, { at, asked: e?.kind === "route" }) : [], blind: c ? blindSpots(c, { at, ours: (m) => methods.has(m) }) : { chosen: [], untyped: [], methods: [] } };
  });
  const withQ = rows.filter((r) => r.qs.length).sort((a, b) => rankOf(a) - rankOf(b));
  const out = [];
  if (f.intent) out.push(`What this project is for: ${f.intent}`, "");
  for (const r of withQ.slice(0, MAX_ASKED)) {
    out.push(`${r.id}${r.e?.kind ? `  (${r.e.kind})` : ""}`);
    for (const q of r.qs) out.push(`  ${q.harm.toUpperCase()}  ${q.ask}`, `         because it calls ${q.because.join(", ")}`);
    out.push("");
  }
  if (withQ.length > MAX_ASKED) out.push(`${withQ.length - MAX_ASKED} more entry points run this and raise questions: ${withQ.slice(MAX_ASKED, MAX_ASKED + 5).map((r) => r.id).join(", ")}${withQ.length > MAX_ASKED + 5 ? ", …" : ""}`, "");
  if (!withQ.length) out.push(`${some(ids, 5)}: no question raised. VibeGraph sees no call here that stores, fetches, sends or runs anything. That does not mean nothing can go wrong.`, "");
  const shown = withQ.length ? withQ.slice(0, MAX_ASKED) : rows.slice(0, MAX_ASKED);
  const chosen = [...new Set(shown.flatMap((r) => r.blind.chosen))], untyped = [...new Set(shown.flatMap((r) => r.blind.untyped))];
  if (chosen.length || untyped.length) {
    out.push("What VibeGraph cannot see past here, so read it yourself:");
    if (chosen.length) out.push(`  It runs something chosen while running: ${some(chosen, 4)}. Nothing behind that is in the questions.`);
    if (untyped.length) out.push(`  It calls this project's own methods on objects whose type the code does not say: ${some(untyped, 4)}.`);
    const from = [...new Set([file, ...shown.map((r) => r.id.slice(0, r.id.lastIndexOf(":")))].filter(Boolean))];
    // a method only one file defines says where to look; a name several share does not
    const named = shown.flatMap((r) => r.blind.methods).map((m) => methods.get(m)).filter((fs) => new Set(fs).size === 1).map((fs) => fs[0]);
    const next = askNext(env, root, chosen.length ? from : [], ids, named);
    if (next.length) out.push(`  Ask about these too, which no path above reaches: ${some(next, 6)}`);
    out.push("");
  }
  const have = promisesFor(f.promises, file ? [file] : [], ids);
  out.push(have.length ? "Promises already made here:" : "No promise is written for this yet.", ...have.map((p) => `  ${line(p)}`));
  out.push("", "These are questions, not findings. A person answers them; `promise add` records the answer.");
  return ok(out.join("\n"));
}

export function runPromise(args, env = process.env, io = undefined) {
  const [sub = "list", ...rest] = args[0]?.startsWith("--") ? ["list", ...args] : args;
  const root = process.cwd();
  let o, pos, f;
  try { ({ o, pos } = parse(rest)); f = open(root); } catch (e) { return bad(e.message); }
  const byId = new Map(f.promises.map((p) => [p.id, p]));
  const readOnly = () => bad(`${f.rel} was written by hand before this command existed. Change it there; \`ask\`, \`list\`, \`match\`, \`close\` and \`report\` read it`);

  if (sub === "ask") return pos[0] ? ask(root, f, pos[0]) : bad("name a file or an entry id");
  if (sub === "wide") return ok(WIDE);
  if (sub === "pick") return ok(pickText(f, !!o.feature));
  if (sub === "ticket") {
    let request = pos.join(" ").trim();
    if (o.file) { try { request = readFileSync(isAbsolute(o.file) ? o.file : resolve(root, o.file), "utf8"); } catch { return bad(`cannot read ${o.file}`); } }
    if (!request.trim()) return bad("give the request in quotes, or --file <file>");
    const added = ticketPromises(confirmedPromises(root), request);
    if (!added) return o.section ? ok("") : ok(request.trimEnd());
    return ok(o.section ? added.section.trimEnd() : `${request.trimEnd()}\n\n\n${added.section.trimEnd()}`);
  }
  if (sub === "owes") {
    const ids = [...new Set(pos.join(",").split(",").map((x) => x.trim()).filter(Boolean))], unknown = ids.find((x) => !byId.has(x));
    if (!ids.length || unknown) return bad(`name existing promise ids; got "${unknown ?? ""}"`);
    if (ids.length > MAX_PICKED) return bad(`choose at most ${MAX_PICKED}; a longer list does not get used`);
    return ok(briefText(root, ids.map((x) => byId.get(x)), true));
  }
  if (sub === "gaps") return ok(gapsText(loadEnvelope(root, null, pipelineHere(root), { cache: true }).envelope, f));
  if (sub === "rulings") {
    const words = pos.join(" ").trim(), p = byId.get(words);
    if (!words) return bad("name a promise, or give the words in quotes");
    return ok([...(p ? [`${p.id}  ${p.text}`, ""] : []), ...rulingsText(root, p?.text ?? words)].join("\n"));
  }
  if (sub === "list") {
    let rows = f.promises;
    if (o.for) {
      const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
      const { file, ids } = entriesFor(envelope, root, o.for);
      rows = promisesFor(f.promises, [file ?? relFile(root, o.for)], ids);
    }
    return ok([f.intent ? `What this project is for: ${f.intent}` : "No intent is written yet. A person writes it: promise intent \"…\"", "",
      ...(rows.length ? rows.map(line) : [o.for ? `No promise names ${o.for} or an entry point that runs it.` : "No promises yet."])].join("\n"));
  }
  if (sub === "intent") {
    if (!f.own) return readOnly();
    if (!pos[0]?.trim()) return bad("say what the project is for, and how it fails people, in quotes");
    save({ ...f, intent: pos[0].trim() });
    return ok(`intent saved in ${f.rel}`);
  }
  if (sub === "add") {
    if (!f.own) return readOnly();
    if (!o.text || !o.wrong) return bad("--text (what the person must get) and --wrong (what broken looks like) are required");
    if (!(o.kind in KINDS)) return bad(`--kind must be one of ${Object.keys(KINDS).join(", ")}`);
    if (!(o.harm in HARMS)) return bad(`--harm must be one of ${Object.keys(HARMS).join(", ")}`);
    if (!!o.quote !== !!o.ref) return bad("--quote and --ref go together");
    if (o.quote) {
      const at = join(root, o.ref.replace(/:\d+$/, ""));
      const flat = (s) => s.replace(/\s+/g, " ").trim();
      if (relative(root, at).startsWith("..")) return bad("--ref must be inside the project");
      if (!existsSync(at) || !flat(readFileSync(at, "utf8")).includes(flat(o.quote))) return bad(`the quote is not in ${o.ref}`);
    }
    const n = Math.max(0, ...f.promises.map((p) => Number(/^p(\d+)$/.exec(p.id)?.[1] ?? 0))) + 1;
    const p = { id: `p${n}`, entry: o.entry ?? null, kind: o.kind, harm: o.harm, text: o.text, wrong: o.wrong, where: o.where ? [relFile(root, o.where)] : [],
      origin: o["from-bug"] ? "regression" : "forward", decision: "proposed", by: actorOf(env, io), source: o.quote ? { ref: o.ref, quote: o.quote } : null };
    save({ ...f, promises: [...f.promises, p] });
    const auto = autonomousMode(root);
    return ok(`${p.id} proposed${p.source ? "" : ` (nothing quoted: it is a guess until ${whoDecidesText(auto, "a person confirms", "it is confirmed")} it)`}. ${whoDecidesText(auto, "A person confirms it", "Autonomous mode is on, so you may confirm it")}: promise confirm ${p.id}`
      + `\n\nIs it wide enough? ${WIDE}\n\n${rulingsText(root, p.text).join("\n")}`);
  }
  if (sub === "confirm" || sub === "drop") {
    if (!f.own) return readOnly();
    if (!byId.has(pos[0])) return bad(`no promise "${pos[0] ?? ""}"`);
    save({ ...f, promises: sub === "drop" ? f.promises.filter((p) => p.id !== pos[0]) : f.promises.map((p) => (p.id === pos[0] ? { ...p, decision: "confirmed" } : p)) });
    return ok(`${pos[0]} ${sub === "drop" ? "dropped" : "confirmed"}`);
  }
  if (sub === "match") {
    const ids = [...new Set((o.promise ?? "").split(",").map((x) => x.trim()).filter(Boolean))], id = ids[0];
    if (!o.bug) return bad("--bug is required");
    if (!["named", "near", "missed"].includes(o.verdict)) return bad("--verdict must be named, near or missed");
    if (o.verdict === "missed" && id) return bad("missed takes no --promise");
    const unknown = ids.find((x) => !byId.has(x));
    if (o.verdict !== "missed" && (!id || unknown)) return bad(`--promise must be an existing id; got "${unknown ?? ""}"`);
    if (ids.length > MAX_PICKED) return bad(`choose at most ${MAX_PICKED}; a longer list does not get used`);
    const p = byId.get(id);
    const done = append(f, { type: "match", id: randomBytes(4).toString("hex"), at: new Date().toISOString(), bug: o.bug, verdict: o.verdict,
      direction: id ?? null, ...(ids.length > 1 ? { also: ids.slice(1) } : {}), origin: p?.origin ?? null, decision: p?.decision ?? null,
      directionsHash: createHash("sha256").update(f.raw).digest("hex").slice(0, 12), head: head(root) });
    return ids.length ? ok(`${done.text}\n${briefText(root, ids.map((x) => byId.get(x)))}`) : done;
  }
  if (sub === "close") {
    const all = ledgerOf(f);
    if (!all.some((e) => e.type === "match" && e.id === o.id)) return bad(`no match entry "${o.id ?? ""}"`);
    if (all.some((e) => e.type === "close" && e.id === o.id)) return bad(`"${o.id}" is already closed`);
    if (!o.commit) return bad("--commit is required");
    if (!/^\d+$/.test(o.siblings ?? "")) return bad("--siblings must be a whole number");
    return append(f, { type: "close", id: o.id, at: new Date().toISOString(), commit: o.commit, siblings: Number(o.siblings) });
  }
  if (sub === "report") {
    const all = ledgerOf(f), m = all.filter((e) => e.type === "match"), closed = all.filter((e) => e.type === "close");
    const n = (g) => m.filter(g).length, named = (e) => e.verdict === "named";
    return ok([`${m.length} bugs recorded, ${closed.length} closed`,
      `named beforehand: ${n(named)} (${n((e) => named(e) && e.decision === "confirmed")} by a confirmed promise, ${n((e) => named(e) && e.origin === "forward")} by one written before any bug)`,
      `near: ${n((e) => e.verdict === "near")}   missed: ${n((e) => e.verdict === "missed")}`,
      `other places found with the same mistake: ${closed.reduce((s, e) => s + e.siblings, 0)}`].join("\n"));
  }
  return bad(`unknown step "${sub}"\n\n${PROMISE_USAGE}`);
}

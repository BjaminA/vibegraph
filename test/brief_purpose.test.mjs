// Every box scoped when the Brief runs (2026-12-09). On a copy of
// test/fixtures/brief/many_silent (twelve SDKs, eight of them silent boxes),
// through the real CLI, with a stub Claude that answers from its prompt
// (test/fixtures/brief/fake_claude_brief.mjs):
//
//   - one `brief codebase` run scopes every silent box (six in the main call,
//     the rest in a batch) and gives every other box a PURPOSE line, never both;
//   - a full scope replaces a purpose line; a purpose line never replaces a
//     full scope a person ratified;
//   - a ratified scope carries its basis and goes STALE when the code under it
//     changes; `--stale` re-asks exactly those boxes;
//   - `--only scopes` asks only about boxes with no scope (new code);
//   - the prompt hook says what the routed thread's parts are FOR, each box
//     once per session, and marks a stale one.
//
//   npm run test:brief-purpose
import { personEnv } from "./helpers/person.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mergeScopes } from "../src/server/brief_store.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const tmp = mkdtempSync(join(tmpdir(), "vg-brief-purpose-"));
const proj = join(tmp, "p");
const log = join(tmp, "calls.jsonl");
cpSync(join(ROOT, "test/fixtures/brief/many_silent"), proj, { recursive: true });
after(() => rmSync(tmp, { recursive: true, force: true }));
const env = {
  VG_CLAUDE_BIN: `${process.execPath} ${join(ROOT, "test/fixtures/brief/fake_claude_brief.mjs")}`,
  FAKE_BRIEF_LOG: log, VG_CACHE_DIR: join(tmp, "cache"),
};
const cli = (args, extra = {}) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "scripts/cli/main.mjs"), ...args],
  { cwd: ROOT, encoding: "utf-8", env: personEnv({ ...env, ...extra }) });
const calls = () => (existsSync(log) ? readFileSync(log, "utf-8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const brief = () => JSON.parse(readFileSync(join(proj, ".vibegraph/brief.json"), "utf-8"));
const arch = () => JSON.parse(readFileSync(join(proj, ".vibegraph/architecture.json"), "utf-8"));
// the hook prints Claude Code's JSON; its context is the text
const hookText = (r) => { try { return JSON.parse(r.stdout).hookSpecificOutput?.additionalContext ?? ""; } catch { return ""; } };
const partLines = (text) => [...text.matchAll(/^- "([^"]+)" \((?:process|tool|hub|broker)\)/gm)].map((m) => m[1]);
const SILENT = ["tool:@sendgrid/mail", "tool:acme-audit", "tool:acme-ledger", "tool:acme-notify", "tool:acme-quota", "tool:cloud:aws:s3", "tool:nodemailer", "tool:stripe"];
const nightly = join(proj, "jobs/nightly.mjs");

test("mergeScopes: a full scope replaces a purpose line; a purpose line never replaces a full scope", () => {
  const purpose = { box: "a", summary: "for a", words: [], cites: [], purposeOnly: true };
  const full = { box: "a", summary: "a, in full", words: [], cites: [] };
  assert.deepEqual(mergeScopes([purpose], [full]), [full]);
  assert.deepEqual(mergeScopes([full], [purpose]), [full]);
});

test("one run scopes every silent box in batches and gives every other box a purpose line", () => {
  const est = cli(["brief", "codebase", proj, "--skip-groups", "--estimate"]);
  assert.match(est.stdout, /≈ 2 calls.*8 silent box\(es\) to scope, a purpose line for 6 more/, est.stdout + est.stderr);
  const r = cli(["brief", "codebase", proj, "--skip-groups"]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const c = calls();
  assert.equal(c.length, 2, "the main call and one batch");
  assert.equal(c[0].silent.length, 6);
  assert.equal(c[0].purpose.length, 6, "every box that is not silent, and no other");
  assert.deepEqual([...c[0].silent, ...c[1].silent].sort(), SILENT, "every silent box, once");
  assert.deepEqual(c[1].purpose, [], "a batch asks no purpose line again");
  for (const id of c[0].purpose) assert.ok(!SILENT.includes(id), `${id}: a silent box gets a full scope, not a purpose line`);
  const scopes = brief().proposed.scopes;
  assert.equal(scopes.length, 14, "each of the 14 boxes once");
  assert.equal(scopes.filter((s) => s.purposeOnly).length, 6);
  assert.ok(scopes.every((s) => /^s2:[0-9a-f]{16}$/.test(s.basis ?? "")), "every scope is stamped with its basis");
  assert.match(r.stdout, /scopes batch 1: 2 scope\(s\), 0 purpose line\(s\), 0 refused/);
});

test("purpose lines the model skipped are said, not asked again in another call", () => {
  const p2 = join(tmp, "p2"), log2 = join(tmp, "calls2.jsonl");
  cpSync(join(ROOT, "test/fixtures/brief/many_silent"), p2, { recursive: true });
  const r = cli(["brief", "codebase", p2, "--skip-groups"], { FAKE_BRIEF_LOG: log2, FAKE_BRIEF_SKIP_PURPOSE: "1" });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const c = readFileSync(log2, "utf-8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(c.length, 2, "the main call and the batch the silent boxes need; none for purpose lines alone");
  assert.match(r.stdout, /6 box\(es\) the model left unscoped: `brief codebase --only scopes` asks again/);
});

test("--only scopes with every box answered asks nothing", () => {
  const before = calls().length;
  const r = cli(["brief", "codebase", proj, "--only", "scopes"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /every box has a scope already/);
  assert.equal(calls().length, before, "no model call");
});

test("ratified: purpose lines and full scopes land in architecture.json; a purpose line does not replace a person's full scope", () => {
  // a person scoped axios in full before; the Brief only has a purpose line for it.
  // Its basis is in the first scheme (16 hex, no prefix) and matches nothing
  // made now: not judged, so not STALE (the `scope list` below)
  const a0 = existsSync(join(proj, ".vibegraph/architecture.json")) ? arch() : { version: "1", groups: [], names: {} };
  const ratifiedAxios = { at: "2026-12-01T00:00:00.000Z", model: "person", summary: "the status ping, read by hand", words: [], in: [], out: [], refused: [], ratifiedAt: "2026-12-01T00:00:00.000Z", basis: "0123456789abcdef" };
  writeFileSync(join(proj, ".vibegraph/architecture.json"), JSON.stringify({ ...a0, scopes: { ...(a0.scopes ?? {}), "tool:axios": { node: "tool:axios", ratified: ratifiedAxios } } }, null, 2));
  const r = cli(["brief", "codebase", "ratify", "scopes", proj]);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const sc = arch().scopes;
  assert.equal(sc["tool:axios"].ratified.summary, "the status ping, read by hand", "the full scope stays");
  assert.equal(sc["tool:pg"].ratified.purposeOnly, true);
  assert.match(sc["tool:pg"].ratified.summary, /Keeps the nightly sync going through tool:pg/);
  assert.equal(sc["tool:acme-ledger"].ratified.purposeOnly, undefined);
  for (const id of SILENT) assert.ok(sc[id]?.ratified, `${id} ratified`);
  const list = cli(["scope", "list", "--root", proj]);
  assert.equal(list.status, 0, `nothing stale yet:\n${list.stdout}`);
});

test("the prompt hook says what the thread's parts are for, each box once per session", () => {
  const p = cli(["hook", "run", "prompt", "--prompt", "change jobs/nightly.mjs to retry the ledger post", "--root", proj, "--session", "s1"]);
  assert.equal(p.status, 0, p.stderr);
  const text = hookText(p);
  assert.match(text, /## What its parts are for \(ratified/, p.stdout);
  const first = partLines(text);
  assert.equal(first[0], "Scripts · jobs", "the process first");
  assert.match(text, /- "Scripts · jobs" \(process\): Keeps the nightly sync going/);
  assert.equal(first.length, 6, `at most six lines a thread: ${first}`);
  const again = cli(["hook", "run", "prompt", "--prompt", "and log it in jobs/nightly.mjs", "--root", proj, "--session", "s1"]);
  const second = partLines(hookText(again));
  assert.ok(second.length > 0, "the next parts, on the next prompt");
  for (const name of second) assert.ok(!first.includes(name), `${name} was given already this session`);
});

test("a scope goes STALE when its code changes; --stale re-asks exactly those boxes; new code is asked by --only scopes", () => {
  writeFileSync(nightly, readFileSync(nightly, "utf-8").replace("quota.take({ units: 1 })", "quota.take({ units: 2 })"));
  const list = cli(["scope", "list", "--root", proj]);
  assert.equal(list.status, 1, list.stdout);
  assert.match(list.stdout, /tool:acme-quota: ratified \([^)]*STALE/);
  assert.doesNotMatch(list.stdout, /tool:pg: ratified \([^)]*STALE/, "the db call did not change");
  assert.doesNotMatch(list.stdout, /tool:acme-audit: ratified \([^)]*STALE/, "a call on a nearby line is not this box's code");
  const staleBoxes = [...list.stdout.matchAll(/^(\S+): ratified \([^)]*STALE/gm)].map((m) => m[1]).sort();

  const s2 = cli(["hook", "run", "prompt", "--prompt", "change jobs/nightly.mjs to retry", "--root", proj, "--session", "s2"]);
  // a new session gets the parts again, the stale ones marked
  assert.match(hookText(s2), /- "acme-quota" \(tool\): [^\n]*\[STALE: the code under it changed/);
  assert.doesNotMatch(hookText(s2), /- "@sendgrid\/mail" \(tool\): [^\n]*STALE/, "its call is lines away");

  const before = calls().length;
  const st = cli(["brief", "codebase", proj, "--stale"]);
  assert.equal(st.status, 0, st.stderr + st.stdout);
  const asked = calls().slice(before);
  assert.equal(asked.length, 1);
  assert.deepEqual([...asked[0].silent, ...asked[0].purpose].sort(), staleBoxes, "exactly the stale boxes");

  writeFileSync(nightly, readFileSync(nightly, "utf-8")
    .replace('import quota from "acme-quota";', 'import quota from "acme-quota";\nimport billing from "acme-billing";')
    .replace("  await quota.take({ units: 2 });", "  await quota.take({ units: 2 });\n  await billing.charge({ cents: 5 });"));
  const pkg = join(proj, "jobs/package.json");
  writeFileSync(pkg, readFileSync(pkg, "utf-8").replace('"acme-quota": "1.0.0"', '"acme-quota": "1.0.0", "acme-billing": "1.0.0"'));
  const n0 = calls().length;
  const only = cli(["brief", "codebase", proj, "--only", "scopes"]);
  assert.equal(only.status, 0, only.stderr + only.stdout);
  const grew = calls().slice(n0);
  assert.equal(grew.length, 1);
  assert.deepEqual(grew[0].silent, ["tool:acme-billing"], "only the box the new code made");
  assert.deepEqual(grew[0].purpose, []);
  // the new import moved every call below it a line down: moved is not changed
  assert.doesNotMatch(cli(["scope", "list", "--root", proj]).stdout, /tool:(pg|openai|axios): ratified \([^)]*STALE/);
});

test("architecture.md says a purpose line apart from a full scope", () => {
  assert.equal(cli(["brief", "codebase", "ratify", "scopes", proj]).status, 0);
  const exp = cli(["export", proj]);
  assert.equal(exp.status, 0, exp.stderr);
  const md = readFileSync(join(proj, ".vibegraph/knowledge/architecture.md"), "utf-8");
  // a purpose line leads the row; a full scope stays the note after it
  const rows = md.split("\n").filter((l) => /^- \*\*(pg|acme-ledger)\*\*/.test(l)).join("\n");
  assert.match(md, /- \*\*pg\*\* — Keeps the nightly sync going through tool:pg\. _\(purpose, [^)]*ratified\)_ — in: /, rows);
  assert.match(md, /- \*\*acme-ledger\*\* — in: [^\n]*_\(scoped by [^)]*ratified: Stub scope for tool:acme-ledger/, rows);
});

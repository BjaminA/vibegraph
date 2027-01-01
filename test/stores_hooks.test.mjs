// Data stores proposed from facts and ratified by a person, the post-edit hook
// on files that are not source, VibeGraph's own model sessions standing the
// hooks aside, and the WSL default of `hook install` (2026-10-30,
// src/server/store_table.ts, scripts/cli/stores.mjs, hook_data.mjs,
// src/shared/own_call.ts; a field review's §3.4 and §3.10). Fixture
// test/fixtures/rules/integrity_demo, copied into a throwaway git repository.
//
//   npm run test:stores-hooks
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { proposeStores, withProposal, decideStore, loadStores, saveStores, storeFor } from "../src/server/store_table.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";
import { personOnlyStep } from "../scripts/cli/actor.mjs";
import { actAsPerson } from "./helpers/person.mjs";
actAsPerson(); // acts as a person, whoever runs it

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let tmp, p;
before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-stores-"));
  p = join(tmp, "proj");
  cpSync(join(ROOT, "test/fixtures/rules/integrity_demo"), p, { recursive: true });
  mkdirSync(join(p, "dist")); writeFileSync(join(p, "dist/out.json"), "[{}]\n");
  mkdirSync(join(p, "records")); for (const n of ["a", "b"]) writeFileSync(join(p, `records/${n}.json`), JSON.stringify({ $schema: "../schema/record.json", id: n }));
  mkdirSync(join(p, ".github/workflows"), { recursive: true });
  writeFileSync(join(p, ".github/workflows/ci.yml"), "jobs:\n  build:\n    steps:\n      - run: python tools/build.py && git diff --exit-code -- dist\n");
  // 2026-11-03: a certificate and a key, ignored by name; read by their armor lines only.
  // The armor is assembled here so no key-shaped literal sits in the repository.
  mkdirSync(join(p, "certs"));
  const armor = (kind) => `-----BEGIN ${kind}-----\nbm90IGEga2V5LCBub3QgYSBjZXJ0aWZpY2F0ZQ==\n-----END ${kind}-----\n`;
  writeFileSync(join(p, "certs/app.pem"), armor("CERTIFICATE"));
  writeFileSync(join(p, "certs/app-key.pem"), armor(["PRIVATE", "KEY"].join(" ")));
  writeFileSync(join(p, ".gitignore"), ".env\nnode_modules/\ncerts/app-key.pem\ncerts/app.pem\n");
  const git = (...a) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...a], { cwd: p, stdio: "ignore" });
  git("init", "-q"); git("add", "-A", "-f"); git("commit", "-q", "-m", "base");
});
after(() => rmSync(tmp, { recursive: true, force: true }));
const cli = (args, env = {}) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "scripts/cli/main.mjs"), ...args], { cwd: ROOT, encoding: "utf-8", env: { ...process.env, VG_CACHE_DIR: join(tmp, "cache"), ...env } });

test("stores are proposed from the code's paths, .gitignore, schemas and CI, each with its evidence", () => {
  const env = buildPolyglotEnvelope(p).envelope;
  const by = Object.fromEntries(proposeStores(p, env.files).map((e) => [e.glob, e]));
  assert.equal(by["data/**"].kind, "records");
  assert.deepEqual(by["data/**"].writers, ["tools/edit.py"]);
  assert.deepEqual(by["data/**"].readers, ["tools/build.py"]);
  assert.equal(by["dist/**"].kind, "generated");
  assert.ok(by["dist/**"].evidence.some((e) => e.startsWith("ci: .github/workflows/ci.yml:4")), by["dist/**"].evidence.join("; "));
  assert.equal(by["archive/**"].kind, "archive");
  assert.equal(by["**/.env"].kind, "secret", "from .gitignore; never read");
  assert.equal(by["records/**"].kind, "records");
  assert.ok(!Object.keys(by).some((g) => g.startsWith("node_modules")), "tooling folders are not stores");
});

test("a certificate is not a secret: a PEM file is read by its armor lines; a private key stays one", () => {
  const env = buildPolyglotEnvelope(p).envelope;
  const notes = [];
  const by = Object.fromEntries(proposeStores(p, env.files, notes).map((e) => [e.glob, e]));
  assert.equal(by["certs/app-key.pem"]?.kind, "secret");
  assert.equal(by["certs/app.pem"], undefined, "a certificate is public material");
  assert.deepEqual(notes, ["certs/app.pem is not proposed as a secret: it holds a certificate or a public key and no private key (read by its PEM armor lines only)"]);
  const r = cli(["stores", "propose", "--dry-run", "--root", p]);
  assert.match(r.stdout, /Left out:\n  certs\/app\.pem is not proposed as a secret/);
});

test("`stores propose` writes proposals; a person agrees through the inbox; the table keeps who", () => {
  const r = cli(["stores", "propose", "--root", p]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /store\(s\) proposed/);
  assert.equal(personOnlyStep("stores", ["agree", "dist/**"]), "stores agree");
  assert.equal(personOnlyStep("stores", ["propose"]), null, "proposing is not a decision");
  const items = buildInbox(p).filter((i) => i.kind === "store");
  assert.ok(items.some((i) => i.id === "store:dist/**" && i.decidable), items.map((i) => i.id).join(", "));
  const d = decideInbox(p, "store:dist/**", "agree", { who: "Pat", via: "terminal" });
  assert.ok(d.ok, d.detail);
  const dist = loadStores(p).entries.find((e) => e.glob === "dist/**");
  assert.equal(dist.status, "ratified");
  assert.equal(dist.decided.who, "Pat");
  const again = withProposal(loadStores(p), []);
  assert.ok(again.entries.some((e) => e.glob === "dist/**" && e.status === "ratified"), "a new proposal keeps what was ratified");
  const all = decideStore(loadStores(p), "*", true, { who: "Pat" });
  saveStores(p, all.table);
  assert.equal(storeFor(loadStores(p).entries, "dist/out.json").kind, "generated");
});

test("the post-edit hook reads an edit to a file that is not source when a store, a rule or a command does", () => {
  mkdirSync(join(p, ".vibegraph"), { recursive: true });
  writeFileSync(join(p, ".vibegraph/constraints.json"), JSON.stringify({ version: "1", constraints: [
    { id: "c1", kind: "invariant", text: "the ledger only grows", scope: { all: true }, source: "human", createdAt: "2026-10-30T00:00:00Z", check: { rule: "append-only", files: ["logs/"] } },
    { id: "c2", kind: "invariant", text: "the records validate", scope: { all: true }, source: "human", createdAt: "2026-10-30T00:00:00Z", check: { rule: "command", run: "exit 0", when: ["records/**"] } },
  ] }));
  writeFileSync(join(p, "dist/out.json"), "[{\"hand\": 1}]\n");
  const out = (file) => { const r = cli(["hook", "run", "post-edit", p, "--file", file]); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  assert.match(out("dist/out.json"), /dist\/out\.json is generated output \(dist\/\*\* in \.vibegraph\/stores\.json, written by tools\/build\.py\)/);
  writeFileSync(join(p, "logs/ledger.log"), "one\nTWO\n");
  assert.match(out("logs/ledger.log"), /\[c1\] the ledger only grows[\s\S]*logs\/ledger\.log \(changed above its end\)/);
  writeFileSync(join(p, "records/a.json"), "{}\n");
  assert.match(out("records/a.json"), /records\/a\.json is watched by c2 \(a project command\): it runs at the end of the turn/);
  writeFileSync(join(p, "README.txt"), "x\n");
  assert.equal(out("README.txt").trim(), "", "nothing reads that edit: nothing said");
});

test("a prompt naming a ratified store is guessed among the threads that touch it, and says so", () => {
  const r = cli(["hook", "run", "prompt", p, "--prompt", "change how build writes the dist output for the map"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Possibly related: thread tools\/build:build[^\n]*a KEYWORD guess within the store dist\/\*\* \(ratified\)/);
});

test("a session VibeGraph started for itself does not run the project's hooks, nor count as fired", () => {
  const fired = (dir) => { try { return execFileSync("find", [dir, "-name", "hooks-fired.json"], { encoding: "utf-8" }).trim(); } catch { return ""; } };
  const hook = (cache, extra) => spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(ROOT, "scripts/cli/main.mjs"), "hook", "prompt", "--root", p], { cwd: ROOT, encoding: "utf-8", input: "{}", env: { ...process.env, VG_CACHE_DIR: cache, ...extra } });
  const own = hook(join(tmp, "own-cache"), { VG_OWN_CALL: "1" });
  assert.equal(own.status, 0, own.stderr);
  assert.equal(own.stdout, "");
  assert.equal(fired(join(tmp, "own-cache")), "", "nothing recorded");
  const person = hook(join(tmp, "person-cache"), {});
  assert.equal(person.status, 0, person.stderr);
  assert.notEqual(fired(join(tmp, "person-cache")), "", "the same call without the marker is recorded");
});

test("hook install inside WSL writes the wsl.exe form when it can, and says which", { skip: !process.env.WSL_DISTRO_NAME && "needs WSL" }, () => {
  const q = join(tmp, "install");
  cpSync(join(ROOT, "test/fixtures/rules/integrity_demo"), q, { recursive: true });
  const r = cli(["hook", "install", q]);
  assert.equal(r.status, 0, r.stderr);
  const commands = JSON.stringify(JSON.parse(readFileSync(join(q, ".claude/settings.local.json"), "utf-8")).hooks);
  if (/writing the wsl\.exe form/.test(r.stdout)) assert.match(commands, /wsl\.exe/);
  else { assert.match(r.stdout, /cannot be built here/); assert.doesNotMatch(commands, /wsl\.exe/); }
  const plain = cli(["hook", "install", "--target", "posix", q]);
  assert.equal(plain.status, 0, plain.stderr);
  assert.doesNotMatch(JSON.stringify(JSON.parse(readFileSync(join(q, ".claude/settings.local.json"), "utf-8")).hooks), /wsl\.exe/);
});

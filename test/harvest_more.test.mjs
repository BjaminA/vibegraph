// The rule harvest reads three more places (2026-11-12, src/server/harvest_more.ts):
// every comment in the code that is not a header or a docstring, markdown under
// .github/, and commit messages. On hono 24 of its maintainers' 37 rules sat in
// such comments or under .github/, and 5 more only in commit messages; the
// harvest had read none of them.
//
//   npm run test:harvest-more
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { harvestRules, formatHarvest } from "../src/server/rule_harvest.ts";
import { commentParagraphs } from "../src/server/harvest_more.ts";
import { citedAt } from "../scripts/cli/constraints.mjs";

let tmp, report, sha;
const put = (rel, text) => { mkdirSync(dirname(join(tmp, rel)), { recursive: true }); writeFileSync(join(tmp, rel), text); };
const git = (...a) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: tmp, encoding: "utf-8" });

before(() => {
  tmp = mkdtempSync(join(tmpdir(), "vg-harvest-more-"));
  put("app/store.py", [
    '"""The store."""', "", "",
    "def write_row(row):",
    "    # Never call commit_all from here: write_row runs inside the caller's transaction.",
    "    return row", "", "",
    "def commit_all():",
    "    return 1", "",
  ].join("\n"));
  put("web/cookie.ts", [
    "// Cookie helpers.", "",
    "export type CookieOptions = {",
    "  /** A __Host- cookie must not carry a Domain attribute; makeCookie refuses one. */",
    "  domain?: string",
    "}", "",
    "/** makeCookie must be given a name; it never trims it. */",
    "export function makeCookie(name: string, opt?: CookieOptions): string {",
    "  const x = name // makeCookie must keep the name byte for byte",
    "  return x",
    "}", "",
  ].join("\n"));
  put(".github/pull_request_template.md", "# Pull request\n\n- [ ] Every change to `makeCookie` must come with a test in web/.\n");
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "store: add write_row\n\nwrite_row must never call commit_all: it runs inside the caller's transaction, and a commit there ends it early.");
  sha = git("rev-parse", "HEAD").trim();
  const env = buildPolyglotEnvelope(tmp).envelope;
  report = harvestRules(tmp, env, buildStackIndex(env, tmp), { min: 0 });
});
after(() => rmSync(tmp, { recursive: true, force: true }));

const find = (re) => report.candidates.filter((c) => re.test(c.quote));

test("a comment inside a function body is read, anchored to its function", () => {
  const [c] = find(/Never call commit_all from here/);
  assert.ok(c, formatHarvest(report, { all: true }));
  assert.equal(c.where, "comment");
  assert.equal(c.under, "write_row()");
  assert.equal(c.file, "app/store.py");
  assert.equal(c.line, 5);
  assert.ok(c.anchors.some((a) => a.kind === "function" && a.id === "write_row"));
});

test("a comment on a type's option and a trailing comment are read; a function's JSDoc is read once, as its docstring", () => {
  assert.equal(find(/__Host- cookie must not carry a Domain/)[0]?.where, "comment");
  assert.equal(find(/keep the name byte for byte/)[0]?.where, "comment");
  const jsdoc = find(/makeCookie must be given a name/);
  assert.equal(jsdoc.length, 1, "the docstring and a comment would be one sentence twice");
  assert.equal(jsdoc[0].where, "docstring");
  assert.equal(find(/^Cookie helpers/).filter((c) => c.where === "comment").length, 0, "a header is not read twice");
});

test(".github/ markdown is read as prose", () => {
  const [c] = find(/must come with a test in web/);
  assert.ok(c);
  assert.equal(c.file, ".github/pull_request_template.md");
});

test("a commit message is read, cited git:<sha> at its line, anchored to the files the commit touched", () => {
  const [c] = find(/write_row must never call commit_all/);
  assert.ok(c);
  assert.equal(c.where, "commit");
  assert.equal(c.file, `git:${sha.slice(0, 12)}`);
  assert.equal(c.line, 3);
  assert.ok(report.read.commits >= 1 && report.read.comments >= 3);
  const ok = citedAt(tmp, { file: c.file, line: c.line, quote: "write_row must never call commit_all" });
  assert.equal(ok.ok, true, ok.error);
  assert.match(ok.quote, /a commit there ends it early/);
  assert.equal(citedAt(tmp, { file: c.file, line: c.line, quote: "write_row may call commit_all freely" }).ok, false, "a sentence the message does not hold is refused");
});

test("comment syntax: a URL in a string is not a comment; SQL and shell comments are read", () => {
  assert.deepEqual(commentParagraphs('const u = "https://x.y/z" // keep the url', "jsts").flat().map((l) => l.text), ["keep the url"]);
  assert.deepEqual(commentParagraphs("select 1; -- rows must stay ordered", "sql").flat().map((l) => l.text), ["rows must stay ordered"]);
  assert.deepEqual(commentParagraphs("#!/bin/bash\n# the lock must be held\necho x # not after this", "bash").map((p) => p.map((l) => l.text)), [["the lock must be held"], ["not after this"]]);
});

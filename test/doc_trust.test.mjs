// Is this document trustworthy? (2026-10-27, Ben: "vibegraph should ask the
// user whether the readme is trustable"): a document VibeGraph reads by itself
// is quoted only once a person confirms it, the answer bound to its content;
// asked in the inbox and by `sources`; the readers (the Brief and plan scope
// facts, the architecture proposal, the tool classifier, the direction draft)
// leave unconfirmed documents out and say so.

import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { projectDocuments, trustedDocFiles, decideDocTrust, unconfirmedNote, isDocTrusted } from "../src/server/doc_trust.ts";
import { buildInbox, decideInbox } from "../src/server/inbox.ts";
import { runSources } from "../scripts/cli/sources.mjs";
import { personOnlyStep } from "../scripts/cli/actor.mjs";
import { projectProse } from "../scripts/cli/project_prose.mjs";
import { docExcerpts } from "../src/server/arch_propose.ts";

const here = dirname(fileURLToPath(import.meta.url));
const project = () => {
  const d = mkdtempSync(join(tmpdir(), "vg-doctrust-"));
  writeFileSync(join(d, "README.md"), "# Pump wear\n\nThe API stores readings in sqlite and the worker forecasts wear every night.\n");
  mkdirSync(join(d, "docs"));
  writeFileSync(join(d, "docs", "ops.md"), "# Operations\n\nOperators restart the worker with systemd when the forecast is late.\n");
  return d;
};
const ben = { who: "Ben", via: "viewer" };
const model = { version: "1", nodes: [{ id: "c:api", kind: "cluster", label: "api", root: "api" }], edges: [], groups: [], notes: [] };

test("never asked, trusted, changed after an edit, not trusted: and only a trusted one is read", () => {
  const root = project();
  try {
    assert.deepEqual(projectDocuments(root).map((d) => [d.rel, d.state, d.head]), [["README.md", "unasked", "Pump wear"], ["docs/ops.md", "unasked", "Operations"]]);
    assert.deepEqual(trustedDocFiles(root, { depth: 3 }), [], "nothing is read before a person answers");
    assert.match(unconfirmedNote(root), /2 project documents not confirmed as trustworthy, left out of this draft \(README\.md, docs\/ops\.md\)/);
    assert.equal(decideDocTrust(root, ["README.md"], true, ben).ok, true);
    assert.deepEqual(trustedDocFiles(root, { depth: 3 }).map((p) => p.slice(root.length + 1)), ["README.md"]);
    appendFileSync(join(root, "README.md"), "\nNew: it also pages the on-call engineer.\n");
    assert.equal(projectDocuments(root)[0].state, "changed", "an edit asks again");
    assert.equal(isDocTrusted(root, "README.md"), false);
    assert.equal(decideDocTrust(root, ["docs/ops.md"], false, ben).ok, true);
    assert.equal(projectDocuments(root)[1].state, "distrusted");
    assert.match(decideDocTrust(root, ["../etc/passwd"], true, ben).detail, /not a project document/);
    assert.match(decideDocTrust(root, ["src/app.py"], true, ben).detail, /not a project document/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("the readers leave unconfirmed documents out: the direction draft's prose and the architecture proposal's excerpts", () => {
  const root = project();
  try {
    assert.equal(projectProse(root).filter((d) => d.ref !== "recent commit subjects").length, 0);
    assert.equal(docExcerpts(root, model).length, 0);
    decideDocTrust(root, "all", true, ben);
    assert.deepEqual(projectProse(root).filter((d) => d.ref !== "recent commit subjects").map((d) => d.ref), ["README.md", "docs/ops.md"]);
    assert.ok(docExcerpts(root, model).some((e) => e.file === "README.md"), "a confirmed README's lines are shown again");
    assert.equal(unconfirmedNote(root), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("asked in the inbox: a decision through it records who and the door", () => {
  const root = project();
  try {
    const items = buildInbox(root).filter((i) => i.kind === "document");
    assert.deepEqual(items.map((i) => i.id), ["document:README.md", "document:docs/ops.md"]);
    assert.match(items[0].title, /Can drafts quote README\.md\? Is it trustworthy\?/);
    assert.match(items[0].detail[1], /Agree: drafts may quote it as it is now \(an edit asks again\)/);
    assert.equal(decideInbox(root, "document:README.md", "agree", { who: "Ben", via: "pane" }).ok, true);
    assert.equal(decideInbox(root, "document:docs/ops.md", "reject", { who: "Ben", via: "pane" }).ok, true);
    assert.deepEqual(buildInbox(root).filter((i) => i.kind === "document"), [], "nothing left to ask");
    appendFileSync(join(root, "README.md"), "\nchanged\n");
    assert.match(buildInbox(root).find((i) => i.id === "document:README.md").title, /changed since it was confirmed: can drafts still quote it\?/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("the CLI lists and answers; answering is a person's step, refused under Claude's mark", () => {
  const root = project();
  try {
    const run = (...a) => runSources([...a, "--root", root]);
    assert.match(run().text, /not asked yet\s+README\.md[\s\S]*2 wait for you/);
    assert.match(run("trust", "README.md").text, /trusted: README\.md; drafts may quote them as they are now/);
    assert.match(run("distrust", "docs/ops.md").text, /not trusted: docs\/ops\.md; drafts leave them out/);
    assert.match(run().text, /Every document has an answer/);
    assert.equal(personOnlyStep("sources", ["trust", "README.md"]), "sources trust");
    assert.equal(personOnlyStep("sources", ["list"]), null);
    const env = { ...process.env, CLAUDECODE: "1" };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", join(here, "../scripts/cli/main.mjs"), "sources", "trust", "--all", "--root", root], { env, encoding: "utf-8" });
    assert.notEqual(r.status, 0, r.stdout);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

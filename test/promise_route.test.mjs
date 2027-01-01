// Promises arrive with the request, by group (src/server/promise_route.ts,
// scripts/cli/promise_context.mjs). A made-up lending library: three groups a
// person named, one promise with no group, one not confirmed.
//
//   npm run test:promise-route
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runHook } from "../scripts/cli/hooks.mjs";
import { MAX_SENT, promiseGroups, routePromises } from "../src/server/promise_route.ts";
import { readPromises } from "../src/shared/promises.ts";
import { TICKET_HEADING, requestWithPromises, ticketPromises } from "../src/server/promise_ticket.ts";
import { runPromise } from "../scripts/cli/promise.mjs";

const p = (id, group, text, wrong, extra = {}) => ({ id, group, text, wrong, entry: null, kind: "value", harm: "wrong", where: [], origin: "forward", decision: "confirmed", ...extra });
const LIST = [
  p("p1", "Borrowing a book", "A book past its return date is never listed as available to borrow.", "A reader reserves a book that is not on the shelf.", { where: ["lib/loans.py"] }),
  p("p2", "Borrowing a book", "A reader can borrow at most the number of books their membership allows.", "A reader walks out with more books than the limit."),
  p("p3", "Borrowing a book", "A reserved book is held for the reader who reserved it, and nobody else can borrow it."),
  p("p4", "Fines and payments", "A fine is charged once for each overdue book, never twice.", "The reader pays the same fine on two visits.", { where: ["lib/fines.py"] }),
  p("p5", "Fines and payments", "A payment that fails leaves the fine unpaid and says so to the reader.", "The fine shows as paid and the money never arrived."),
  p("p6", "Reader accounts", "Nobody sees another reader's loans, address or fines.", "A reader opens a link and reads a stranger's history.", { entry: "lib/accounts.py:show_account" }),
  p("p7", "Reader accounts", "A closed account cannot sign in, and its loans stay on record."),
  p("p8", null, "The opening hours shown are the hours of the branch the reader chose.", null, { where: ["web/branches/hours.py"] }),
  p("p9", "Fines and payments", "A refund goes back to the card that paid.", null, { decision: "proposed" }),
];
const ids = (r) => r.promises.map((x) => x.id);

test("the tree: a person's groups, and the folder of its code for a promise with none", () => {
  const g = promiseGroups(LIST);
  assert.deepEqual(g.map((x) => [x.name, x.promises.length]), [["Borrowing a book", 3], ["Fines and payments", 3], ["Reader accounts", 2], ["web/branches", 1]]);
  assert.deepEqual(g[2].anchors, ["lib/accounts.py"]);
  // a file written before groups existed: its threads are the groups
  const old = readPromises({ threads: [{ name: "Lending", entry: "lib/loans.py:lend", directions: [{ id: "t1.d1", text: "A." }] }] });
  assert.equal(old.promises[0].group, "Lending");
});

test("a request gets its own group, whole, and no other", () => {
  const r = routePromises(LIST, { text: "Add a screen where a reader can pay an overdue fine by card and see the payment." });
  assert.deepEqual(r.groups.map((g) => g.name), ["Fines and payments"]);
  assert.deepEqual(ids(r), ["p4", "p5", "p9"]);
  assert.ok(r.groups[0].terms.length >= 2);
  assert.equal(r.all, LIST.length);
});

test("nothing fits: nothing is sent", () => {
  assert.deepEqual(ids(routePromises(LIST, { text: "Upgrade the web framework to the next major version and fix the linter warnings." })), []);
  // one shared word is not a fit
  assert.deepEqual(ids(routePromises(LIST, { text: "Print the reader newsletter on blue paper in the spring." })), []);
  assert.deepEqual(ids(routePromises([], { text: "pay a fine by card" })), []);
});

test("a file the request names counts for more than words", () => {
  const r = routePromises(LIST, { text: "Tidy the date maths in lib/loans.py so it reads clearly.", files: ["lib/loans.py"] });
  assert.equal(r.groups[0].name, "Borrowing a book");
  assert.deepEqual(r.groups[0].files, ["lib/loans.py"]);
  // the entry point's file is an anchor too, and so is a folder
  assert.equal(routePromises(LIST, { text: "", files: ["lib/accounts.py"] }).groups[0].name, "Reader accounts");
  assert.equal(routePromises([p("x1", "Hours", "Hours are right.", null, { where: ["web/branches"] })], { text: "", files: ["web/branches/list.py"] }).promises.length, 1);
  // with no words, a file nothing names sends nothing
  assert.deepEqual(ids(routePromises(LIST, { text: "", files: ["lib/unrelated.py"] })), []);
});

test("two groups that fit about as well both arrive; a far second does not", () => {
  const both = routePromises(LIST, { text: "When a reader borrows an overdue reserved book, charge the fine for the overdue book to the reader and take the payment." });
  assert.deepEqual(both.groups.map((g) => g.name).sort(), ["Borrowing a book", "Fines and payments"]);
  const one = routePromises(LIST, { text: "Show the reader each fine and each payment, and when a payment fails say the fine is unpaid. Readers borrow books." });
  assert.deepEqual(one.groups.map((g) => g.name), ["Fines and payments"]);
});

test("never more than the cap; the ones nearest the request's words are kept", () => {
  const many = Array.from({ length: 12 }, (_, i) => p(`m${i}`, "Shelving", i === 9 ? "A returned atlas goes back to the oversize shelf." : `Shelf rule ${i} keeps the returned books in order.`));
  const r = routePromises(many, { text: "Add a trolley list for returned books, with the oversize atlas shelf last." });
  assert.equal(r.promises.length, MAX_SENT);
  assert.equal(r.held, 4);
  assert.ok(ids(r).includes("m9"), "the one about the atlas is not the one cut");
  // one group in the whole file: there is nothing to choose, so it is sent
  assert.equal(routePromises(many.slice(0, 3), { text: "Change the colour of the sign-in button on the home page." }).promises.length, 3);
});

let base, root;
before(() => {
  base = mkdtempSync(join(tmpdir(), "vg-promise-route-"));
  root = join(base, "proj");
  process.env.VG_CACHE_DIR = join(base, "cache");
  mkdirSync(join(root, "lib"), { recursive: true });
  mkdirSync(join(root, ".vibegraph"));
  writeFileSync(join(root, "lib/__init__.py"), "");
  writeFileSync(join(root, "lib/loans.py"), "def lend(book, reader):\n    return (book, reader)\n");
  writeFileSync(join(root, "lib/fines.py"), "def charge(reader, amount):\n    return amount\n");
  writeFileSync(join(root, ".vibegraph/promises.json"), JSON.stringify({ version: "1", intent: "Lend books.", promises: LIST }));
});
after(() => { rmSync(base, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; delete process.env.VG_PUSH_PROMISES; });
const hook = (event, input) => runHook(event, input, { absRoot: root, pipeline: {} });
const ctxOf = (r) => r?.json?.hookSpecificOutput?.additionalContext ?? r?.block ?? "";
const ASK = "Please add a screen where a reader can pay an overdue fine by card and see the payment.";

test("the prompt hook sends the group once, confirmed promises only, and again after a compaction", () => {
  const first = ctxOf(hook("prompt", { session_id: "s1", prompt: ASK }));
  assert.match(first, /owes the people who use it[\s\S]*Fines and payments, chosen by the words[\s\S]*- \[p4\] A fine is charged once[\s\S]*Broken looks like: The reader pays the same fine[\s\S]*- \[p5\]/);
  assert.ok(!first.includes("[p9]"), "a promise nobody confirmed is not sent");
  assert.ok(!first.includes("[p1]") && !first.includes("[p6]"), "other groups stay out");
  assert.match(first, /6 more are written for other parts/);
  assert.ok(!ctxOf(hook("prompt", { session_id: "s1", prompt: ASK })).includes("[p4]"), "not twice in one session");
  hook("session-start", { session_id: "s1", source: "compact" });
  assert.ok(ctxOf(hook("prompt", { session_id: "s1", prompt: ASK })).includes("[p4]"));
  // a request about nothing written, a short one, and the switch
  assert.ok(!ctxOf(hook("prompt", { session_id: "s2", prompt: "Upgrade the web framework to the next major version and fix the linter warnings." })).includes("owes the people"));
  assert.ok(!ctxOf(hook("prompt", { session_id: "s3", prompt: "pay fine" })).includes("owes the people"));
  process.env.VG_PUSH_PROMISES = "0";
  assert.ok(!ctxOf(hook("prompt", { session_id: "s4", prompt: ASK })).includes("owes the people"));
  delete process.env.VG_PUSH_PROMISES;
});

test("an edit to a file a group names sends that group, unless the session has it", () => {
  const edit = (session, file) => ctxOf(hook("post-edit", { session_id: session, tool_name: "Edit", tool_input: { file_path: join(root, file) } }));
  const note = edit("e1", "lib/loans.py");
  assert.match(note, /This edit touched code that these promises[\s\S]*Borrowing a book, chosen by the file lib\/loans\.py[\s\S]*\[p1\][\s\S]*\[p3\]/);
  assert.ok(!note.includes("[p4]"));
  assert.ok(!edit("e1", "lib/loans.py").includes("[p1]"), "once");
  // the prompt already gave the fines group: its file's edit says nothing more
  hook("prompt", { session_id: "e2", prompt: ASK });
  assert.ok(!edit("e2", "lib/fines.py").includes("owes") && !edit("e2", "lib/fines.py").includes("[p4]"));
  assert.ok(!edit("e3", "lib/__init__.py").includes("promises"), "a file no promise names");
});

test("the turn's end asks once for the promises to be gone through, only when code changed", () => {
  const stop = (session, extra = {}) => hook("stop", { session_id: session, ...extra });
  // no repository, so no change can be seen: nothing is asked
  hook("prompt", { session_id: "t0", prompt: ASK });
  assert.ok(!stop("t0")?.block);
  const git = (...a) => execFileSync("git", a, { cwd: root, stdio: "ignore" });
  git("init", "-q"); git("add", "-A"); git("-c", "user.email=a@b.c", "-c", "user.name=t", "commit", "-qm", "start");
  hook("prompt", { session_id: "t1", prompt: ASK });
  assert.ok(!stop("t1")?.block, "a turn that changed nothing ends");
  writeFileSync(join(root, "lib/pay.py"), "def pay(reader, card):\n    return True\n");
  const ask = stop("t1")?.block ?? "";
  assert.match(ask, /Before finishing: this work changed code[\s\S]*lib\/pay\.py[\s\S]*- \[p4\] A fine is charged once[\s\S]*- \[p5\]/);
  assert.ok(!ask.includes("[p1]") && !ask.includes("[p9]"));
  assert.ok(!stop("t1")?.block, "once per promise");
  // never while Claude is already going on because of a stop hook
  hook("prompt", { session_id: "t2", prompt: ASK });
  assert.ok(!stop("t2", { stop_hook_active: true })?.block);
  // a session the prompt gave nothing: the group whose file changed is asked
  writeFileSync(join(root, "lib/loans.py"), "def lend(book, reader):\n    return (reader, book)\n");
  const near = stop("t3")?.block ?? "";
  assert.ok(near.includes("[p1]") && near.includes("[p3]") && !near.includes("[p4]"));
  process.env.VG_PUSH_PROMISES = "0";
  assert.ok(!stop("t4")?.block);
  delete process.env.VG_PUSH_PROMISES;
});

test("the first edit to a source file is held back once with the promises; the turn's end then asks nothing more", () => {
  const pre = (session, file, tool = "Write") => hook("pre-edit", { session_id: session, tool_name: tool, tool_input: { file_path: join(root, file) } });
  hook("prompt", { session_id: "b1", prompt: ASK });
  assert.ok(!pre("b1", "notes/plan.md"), "a file that is not code goes through");
  const held = pre("b1", "lib/pay2.py")?.block ?? "";
  assert.match(held, /held back once, before any code is written[\s\S]*- \[p4\][\s\S]*- \[p5\]/);
  assert.ok(!held.includes("[p1]") && !held.includes("[p9]"));
  assert.ok(!pre("b1", "lib/pay2.py"), "the same edit again goes through");
  assert.ok(!(hook("stop", { session_id: "b1" })?.block ?? "").includes("[p4]"), "nothing is asked twice");
  // nothing given at the prompt: the group that names the file
  assert.ok((pre("b2", "lib/loans.py")?.block ?? "").includes("[p1]"));
  assert.ok(!pre("b3", "lib/unrelated.py"));
  // a shell command that writes is held back with what the prompt gave; one that reads is not
  const sh = (session, command) => hook("pre-edit", { session_id: session, tool_name: "Bash", tool_input: { command } });
  hook("prompt", { session_id: "b4", prompt: ASK });
  for (const c of ["ls lib && cat lib/fines.py", "grep -rn fine lib 2>/dev/null | head", "git status && python -m pytest -q 2>&1 | tail -3"]) assert.ok(!sh("b4", c), c);
  assert.ok((sh("b4", "cat > lib/pay3.py <<'EOF'\ndef pay(): pass\nEOF")?.block ?? "").includes("[p4]"));
  assert.ok(!sh("b4", "sed -i 's/a/b/' lib/pay3.py"), "once");
  for (const c of ["sed -i 's/a/b/' lib/fines.py", "python3 - <<'PY'\nopen('x.py','w').write('1')\nPY", "echo 'x = 1' >> lib/fines.py"]) { hook("prompt", { session_id: c, prompt: ASK }); assert.ok(sh(c, c)?.block, c); }
  assert.ok(!sh("b5", "echo 'x = 1' > lib/fines.py"), "nothing given at the prompt and no file known: nothing to say");
});

test("VG_PROMISE_HOLD=first holds the first step of any kind, once, with what the prompt gave", () => {
  process.env.VG_PROMISE_HOLD = "first";
  const step = (session, tool, tool_input) => hook("pre-edit", { session_id: session, tool_name: tool, tool_input });
  assert.ok(!step("f0", "Read", { file_path: join(root, "lib/fines.py") }), "nothing given at the prompt");
  hook("prompt", { session_id: "f1", prompt: ASK });
  const held = step("f1", "Bash", { command: "ls lib" })?.block ?? "";
  assert.match(held, /first step was held back once, before you read any code[\s\S]*write one line for each[\s\S]*- \[p4\][\s\S]*- \[p5\]/);
  assert.ok(!held.includes("[p1]"));
  assert.ok(!step("f1", "Bash", { command: "ls lib" }), "once");
  assert.ok(!step("f1", "Write", { file_path: join(root, "lib/pay4.py") }), "the write is not held a second time");
  delete process.env.VG_PROMISE_HOLD;
});

test("in the request itself: the routed group is written into the task, once, and the hooks then say nothing more", () => {
  const ask = "Add a screen where a reader can pay an overdue fine by card and see the payment.";
  const t = ticketPromises(LIST.filter((x) => x.decision === "confirmed"), ask);
  assert.deepEqual(t.ids, ["p4", "p5"]);
  assert.deepEqual(t.groups, ["Fines and payments"]);
  assert.match(t.section, /^## What this product owes the people who use it\n\nWhen you build or change something[^\n]*\n\n- A fine is charged once for each overdue book, never twice\. \(If it goes wrong: The reader pays the same fine on two visits\.\)\n- A payment that fails/);
  assert.ok(!t.section.includes("[p4]"), "written as the request's own lines, with no ids");
  assert.equal(ticketPromises(LIST, "Upgrade the web framework to the next major version."), null);
  // from the project's file: confirmed only, and never twice
  const made = requestWithPromises(root, ask);
  assert.ok(made.text.startsWith(ask) && made.text.includes(TICKET_HEADING) && !made.text.includes("refund"));
  assert.equal(requestWithPromises(root, made.text).added, null);
  assert.equal(requestWithPromises(root, "Fix the linter warnings in the build.").text, "Fix the linter warnings in the build.");
  process.env.VG_PUSH_PROMISES = "0";
  assert.equal(requestWithPromises(root, ask).text, ask);
  delete process.env.VG_PUSH_PROMISES;
  // the command prints the same request
  const cwd = process.cwd(); process.chdir(root);
  try {
    assert.equal(runPromise(["ticket", ask]).text.trimEnd(), made.text.trimEnd());
    assert.ok(runPromise(["ticket", ask, "--section"]).text.startsWith(TICKET_HEADING));
    assert.equal(runPromise(["ticket", "Fix the linter warnings in the build."]).text.trim(), "Fix the linter warnings in the build.");
    assert.equal(runPromise(["ticket"]).exitCode, 2);
  } finally { process.chdir(cwd); }
  // a session whose prompt carries the section: no block at the prompt, no hold, no ask at the end
  const at = JSON.stringify(hook("prompt", { session_id: "k1", prompt: made.text }) ?? "");
  assert.ok(!at.includes("[p4]") && !at.includes("in the part this request is about"));
  assert.ok(!hook("pre-edit", { session_id: "k1", tool_name: "Write", tool_input: { file_path: join(root, "lib/pay9.py") } })?.block);
  writeFileSync(join(root, "lib/pay9.py"), "def pay():\n    return 1\n");
  assert.ok(!(hook("stop", { session_id: "k1" })?.block ?? "").includes("[p4]"));
});

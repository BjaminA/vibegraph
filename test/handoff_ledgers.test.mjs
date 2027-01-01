// Work from a handoff prompt leaves a ledger, and the ledger is whole (2026-12-31).
//
// WHY. A handoff prompt asks for many things. Two reviews in a row failed
// because nobody could see what had become of each: once the ledger was never
// written, once six items were delivered in another form and no question asked
// the person whether that was accepted.
//
// WHAT, wherever the files are (no folder is named here):
//   - a PROGRESS.md with a milestone heading `### <id>, <yyyy-mm-dd>` needs,
//     below its own folder, a ledger for the prompt whose name starts with that
//     id: 1A-x.prompt.md has 1A-x.prompt-LEDGER.md beside it. A heading with no
//     such prompt is not a milestone, and is ignored;
//   - every item row of a ledger is built, changed, dropped or open;
//   - a built row says where to see it;
//   - a changed or dropped row names a question (Q<n>), and that question is
//     recorded in the PROGRESS.md's folder: open ones are a row of query.md,
//     and a resolved one has left it and is in log.md.
//
// WHAT IT CANNOT SEE: an item the prompt asks for that has no row at all,
// whether a "built" row is true, and whether the ledger is committed (it reads
// the files on disk). A checkout with no such files passes.
//
//   npm run test:handoff-ledgers
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const SKIP = new Set(["node_modules", ".git", ".herbert", ".vibegraph", ".claude", "_archive"]);
const STATES = ["built", "changed", "dropped", "open"];
const read = (p) => (existsSync(p) ? readFileSync(p, "utf-8") : "");

/** Every PROGRESS.md, *.prompt.md and *-LEDGER.md under `root`. */
function handoffFiles(root, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return SKIP.has(e.name) || relative(root, p) === join("test", "fixtures") ? [] : handoffFiles(root, p);
    return e.name === "PROGRESS.md" || /\.prompt\.md$|-LEDGER\.md$/.test(e.name) ? [p] : [];
  }).sort();
}
const isUnder = (p, dir) => !relative(dir, p).startsWith("..");

/** The cells of a Markdown table row; an escaped pipe is part of its cell. */
const cellsOf = (line) => line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());

/** Lines outside code fences, with their numbers: [number, text]. */
function proseLines(text) {
  let fenced = false;
  return text.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => {
    if (/^\s*(```|~~~)/.test(l)) { fenced = !fenced; return false; }
    return !fenced;
  });
}

/** The ids of the milestones a PROGRESS.md records as worked on. */
const recordedIds = (text) => [...new Set(proseLines(text).map(([, l]) => /^### ([A-Za-z0-9]+), \d{4}-\d{2}-\d{2}\s*$/.exec(l)?.[1]).filter(Boolean))];

/** Is Q<n> asked in this folder: a row of query.md, or named in log.md? */
function isRecorded(q, dir) {
  const open = proseLines(read(join(dir, "query.md"))).some(([, l]) => l.trim().startsWith("|") && cellsOf(l)[0] === q);
  return open || new RegExp(`\\b${q}\\b`).test(read(join(dir, "log.md")));
}

/** A ledger's item rows: [{ line, item, state, where }]; `bad` for a row that is neither an item nor a section title. */
function ledgerRows(text) {
  const rows = [];
  let inTable = false;
  for (const [line, l] of proseLines(text)) {
    if (!l.trim().startsWith("|")) { inTable = false; continue; }
    const cells = cellsOf(l);
    if (cells[0] === "Item" && cells[2] === "State") { inTable = true; continue; }
    if (!inTable || cells.every((c) => /^:?-+:?$/.test(c))) continue;
    if (!cells[0] && /^\*\*.+\*\*$/.test(cells[1] ?? "")) continue; // a section title
    rows.push({ line, item: cells[0], state: cells[2] ?? "", where: cells.length > 3 ? cells.at(-1) : "", bad: !cells[0] || cells.length !== 4 });
  }
  return rows;
}

/** What is wrong with one ledger; its questions are recorded in `home`. */
function ledgerProblems(text, home) {
  const rows = ledgerRows(text);
  if (!rows.length) return ["has no item rows (a table headed Item | asked | State | Where)"];
  return rows.flatMap(({ line, item, state, where, bad }) => {
    const at = `line ${line}, ${item || "(no item)"}:`;
    if (bad) return [`${at} a row needs an item and four cells; write a pipe inside a cell as \\|`];
    if (!STATES.includes(state)) return [`${at} state "${state}" is not one of ${STATES.join(", ")}`];
    if (state === "built" && !where) return [`${at} built, but not where`];
    if (state !== "changed" && state !== "dropped") return [];
    const asked = [...new Set(where.match(/\bQ\d+\b/g) ?? [])];
    if (!asked.length) return [`${at} ${state}, but names no question (Q<n>) that asks the person to accept it`];
    return asked.filter((q) => !isRecorded(q, home)).map((q) => `${at} ${state} under ${q}, which neither query.md nor log.md records`);
  });
}

/** Everything wrong with the handoffs under `root`, one line each. */
function handoffProblems(root) {
  const files = handoffFiles(root);
  const homes = files.filter((f) => basename(f) === "PROGRESS.md").map((f) => dirname(f));
  const problems = [];
  for (const home of homes) {
    for (const id of recordedIds(read(join(home, "PROGRESS.md")))) {
      for (const prompt of files.filter((f) => isUnder(f, home) && f.endsWith(".prompt.md") && basename(f).startsWith(`${id}-`))) {
        const ledger = prompt.replace(/\.md$/, "-LEDGER.md");
        if (!files.includes(ledger)) problems.push(`${relative(root, join(home, "PROGRESS.md"))} records ${id}, but ${relative(root, ledger)} does not exist`);
      }
    }
  }
  for (const ledger of files.filter((f) => f.endsWith("-LEDGER.md"))) {
    const home = homes.filter((h) => isUnder(ledger, h)).sort((a, b) => b.length - a.length)[0] ?? dirname(ledger);
    problems.push(...ledgerProblems(read(ledger), home).map((p) => `${relative(root, ledger)}: ${p}`));
  }
  return problems;
}

// ---- on made-up handoffs ----

const tmp = mkdtempSync(join(tmpdir(), "vg-ledgers-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const HEAD = "# Ledger\n\n| Item | What was asked for | State | Where, or why |\n| :--- | :--- | :--- | :--- |\n| | **Opening** | | |\n";
const GOOD = `${HEAD}| A1 | "one \\| two" | built | [a.ts](a.ts), either \\| or |\n| A2 | "b" | changed | Q5, accept this form? |\n| A3 | "c" | dropped | Q2, answered: leave it out |\n| A4 | "d" | open | not built |\n`;
/** A handoff folder; `ledger: null` leaves the ledger out. */
function handoff({ ledger = GOOD, progress = "# Progress\n\n### 1A, 2026-12-27\n\nDone.\n\n### Handoff to 1B\n" } = {}) {
  const root = join(tmp, `p${++n}`);
  const put = (rel, text) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); };
  put("plans/PROGRESS.md", progress);
  put("plans/query.md", "| Number | State | Query |\n|---|---|---|\n| Q5 | open | Accept this form? See Q7. |\n");
  put("plans/log.md", "Queries: Q2 resolved, leave it out.\n");
  put("plans/first/1A-start.prompt.md", "Do this.\n");
  put("plans/first/1B-next.prompt.md", "Do that.\n");
  if (ledger !== null) put("plans/first/1A-start.prompt-LEDGER.md", ledger);
  return root;
}
const row = (state, where) => `${HEAD}| A1 | "a" | ${state} | ${where} |\n`;
const only = (root) => { const p = handoffProblems(root); assert.equal(p.length, 1, p.join("\n") || "nothing refused"); return p[0]; };

test("accepts a whole ledger, and a checkout with no handoffs", () => {
  assert.deepEqual(handoffProblems(handoff()), []);
  const empty = join(tmp, "empty");
  mkdirSync(empty);
  assert.deepEqual(handoffProblems(empty), []);
});

test("refuses a recorded milestone with no ledger; a heading with no prompt is not a milestone", () => {
  assert.match(only(handoff({ ledger: null })), /PROGRESS\.md records 1A, but .*1A-start\.prompt-LEDGER\.md does not exist/);
  assert.deepEqual(handoffProblems(handoff({ progress: "### 9Z, 2026-12-29\n### Maintenance before 1B, 2026-12-29\n```\n### 1B, 2026-12-29\n```\n" })), []);
});

test("refuses a changed or dropped row with no question, or one recorded nowhere", () => {
  assert.match(only(handoff({ ledger: row("changed", "built another way") })), /A1: changed, but names no question/);
  assert.match(only(handoff({ ledger: row("dropped", "not needed") })), /A1: dropped, but names no question/);
  assert.match(only(handoff({ ledger: row("changed", "Q9, accept?") })), /under Q9, which neither query\.md nor log\.md records/);
  assert.match(only(handoff({ ledger: row("changed", "Q7, accept?") })), /under Q7/, "a question another question mentions is not itself recorded");
});

test("refuses an unknown state, a built row that says no place, a malformed row and an empty ledger", () => {
  assert.match(only(handoff({ ledger: row("done", "a.ts") })), /state "done" is not one of built, changed, dropped, open/);
  assert.match(only(handoff({ ledger: row("built", "") })), /A1: built, but not where/);
  assert.match(only(handoff({ ledger: row("built", "a | b") })), /four cells/);
  assert.match(only(handoff({ ledger: "# Ledger\n\nAll done.\n" })), /has no item rows/);
});

// ---- on this repository ----

test("every handoff in this repository has a whole ledger", (t) => {
  t.diagnostic(`${handoffFiles(REPO).filter((f) => f.endsWith("-LEDGER.md")).length} ledger(s) read`);
  const problems = handoffProblems(REPO);
  assert.equal(problems.length, 0, `${problems.join("\n")}\n\nWrite a row for everything the prompt asks. Where something was delivered in another form or left out, ask the person in query.md and name that question in the row.`);
});

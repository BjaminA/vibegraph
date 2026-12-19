// `promise pick`, `rulings` and `gaps` (2026-12-17), and the short brief `match`
// prints. Measured before it was built: the whole list in front of a session
// did no more for its fix than the same list without the promise that applied,
// while that one promise beside the ticket did. So a session first CHOOSES from
// the list, and then works from what it chose. The choosing is by meaning, so it
// is Claude's: word overlap missed a promise whose words the ticket never used.
import { existsSync, readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, relative } from "node:path";
import { docFiles } from "../../src/server/doc_files.ts";
import { proseSentences } from "../../src/server/rule_harvest.ts";
import { isRuling, rulingsAbout } from "../../src/shared/promise_rulings.ts";
import { HARMS } from "../../src/shared/promises.ts";

/** More than this and the session is back to holding a list. */
export const MAX_PICKED = 3;
const SKIP = /(^|\/)(_?archive|vendor|third_party|node_modules|\.vibegraph|direction-truth)\//i;
const clip = (s, n = 320) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, "")} …` : s);

/** Every sentence in the project's documents that records a decision. */
export function rulingLines(root) {
  let files;
  try {
    files = execFileSync("git", ["-C", root, "ls-files", "-z", "-co", "--exclude-standard", "--", "*.md", "*.mdx"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 }).split("\0").filter(Boolean);
  } catch { files = docFiles(root, { maxFiles: 400, depth: 5 }).map((f) => relative(root, f).split("\\").join("/")); }
  const out = [];
  for (const file of files) {
    const abs = join(root, file);
    if (SKIP.test(file) || !existsSync(abs) || statSync(abs).size > 3_000_000) continue;
    for (const s of proseSentences(readFileSync(abs, "utf8"))) if (isRuling(s.text)) out.push({ file, line: s.line, text: s.text });
  }
  return out;
}

const hitLines = (hits) => hits.map((h) => `  ${h.file}:${h.line}  ${clip(h.text)}`);
/** The decisions written down about the same thing as these words, or none. */
export function rulingsText(root, text) {
  const hits = rulingsAbout(text, rulingLines(root));
  return hits.length ? ["Decisions this project wrote down that share its words. Some will be about something else, so read them:", ...hitLines(hits)]
    : ["No decision in this project's documents shares enough of its words. That is not proof that nobody decided it."];
}

export function pickText(f, feature = false) {
  if (!f.promises.length) return feature ? "No promises are written yet, so there is nothing to choose from." : "No promises are written yet, so there is nothing to choose from. Record the bug as missed.";
  return [...(f.intent ? [`What this project is for: ${f.intent}`, ""] : []),
    // first, not last: a long list is often read through `head`
    ...(feature ? [`Choose at most ${MAX_PICKED} that what you are about to build could break, best first: in what it adds, and in what it changes.`,
      "Think of the cases the request does not mention: a value that is missing or odd, a step that fails, a person or record it leaves out. Often none fits.",
      "Next: promise owes <id>[,<id>]"]
    : [`Choose at most ${MAX_PICKED} that this problem breaks, best first. Judge what the person got, not shared words.`,
      "Often none fits: a promise that is only about the same screen is not a match. Say missed then.",
      "Next: promise match --bug \"…\" --verdict named|near --promise <id>[,<id>]   (or --verdict missed)"]), "",
    ...f.promises.map((p) => `${p.id}  ${p.text}`)].join("\n");
}

/** What the session works from: the chosen promises alone, and the decisions near them.
 *  Measured before the feature form was built (8 made-up features, 2 runs each): with the
 *  promise beside the request 13 of 16 builds gave what it owes, with the whole list on file 3. */
export function briefText(root, chosen, feature = false) {
  const out = [feature ? "The request does not say this, and what you build must still make it true, in what it adds and in what it changes:"
    : "Your fix must make this true by every route a person can reach it, not only the one reported:"];
  for (const p of chosen) out.push(`  ${p.id}  ${p.text}`, ...(p.wrong ? [`      broken looks like: ${p.wrong}`] : []));
  const all = rulingLines(root), seen = new Map();
  for (const p of chosen) for (const h of rulingsAbout(p.text, all, { max: 2 })) seen.set(`${h.file}:${h.line}`, h);
  if (seen.size) {
    out.push("", "Read these decisions first. If one allows what the promise forbids, the decision stands: keep it, and tell the person the two disagree.", ...hitLines([...seen.values()].slice(0, 4)));
  }
  out.push("", feature ? "Before you finish, name the case in which your build would break each one, and test that case through the feature's own way in. Where the request and a promise pull apart, keep both if you can, and tell the person what you added."
    : "Before you finish, search for every other place that shows, stores, changes, sends or deletes the same thing. Fix the ones that break this too, and say which you checked.");
  return out.join("\n");
}

/** How to write one that the next bug cannot step round. From a test: of 45
 *  made-up bugs, 5 broke a promise as written and 21 slipped past a narrow one. */
export const WIDE = `State the result for the person, not the place you saw it:
  every act               not only shown, but changed, sent, deleted and counted
  every way to be wrong   too much, too little, missing, out of date, someone else's
  unknown                 say what they get when it is not known
  the check itself        if it wrongly passes, the promise is still broken
Stay true to what was said. If the person it came from would disagree, it is too wide.`;

const fileOf = (id) => id.slice(0, id.lastIndexOf(":"));
/** What people or a timetable start, by folder, that no promise names. */
export function gapsText(env, f) {
  const named = new Set(f.promises.flatMap((p) => [p.entry, ...p.where]).filter(Boolean).flatMap((w) => [w, w.replace(/:.*$/, "")]));
  const starts = env.entryPoints.filter((e) => e.kind !== "test" && e.kind !== "public_api");
  const folders = new Map();
  for (const e of starts) {
    const dir = dirname(fileOf(e.id)), row = folders.get(dir) ?? { all: 0, open: [] };
    row.all++;
    if (!named.has(e.id) && !named.has(fileOf(e.id))) row.open.push(e.id);
    folders.set(dir, row);
  }
  const rows = [...folders].filter(([, r]) => r.open.length).sort((a, b) => b[1].open.length - a[1].open.length || a[0].localeCompare(b[0]));
  const open = rows.reduce((n, [, r]) => n + r.open.length, 0);
  // a file written before `harm` was recorded says nothing about which ways are covered
  const none = f.promises.some((p) => !p.harm) ? [] : Object.entries(HARMS).filter(([h]) => h !== "other" && !f.promises.some((p) => p.harm === h)).map(([h, t]) => `${h} (${t})`);
  return [`${starts.length - open} of ${starts.length} things a person or a timetable starts are named by a promise.`,
    ...(rows.length ? ["", "Not named, by folder:", ...rows.slice(0, 12).map(([d, r]) => `  ${d}: ${r.open.length} of ${r.all}, such as ${r.open.slice(0, 3).join(", ")}`)] : []),
    ...(rows.length > 12 ? [`  and ${rows.length - 12} more folders`] : []),
    ...(none.length ? ["", `No promise says what would be: ${none.join("; ")}.`] : []),
    "", "A gap is a place to ask `promise ask <file>`, not a fault. A promise can also hold somewhere it does not name."].join("\n");
}

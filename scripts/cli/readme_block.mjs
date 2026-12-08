// vg-readme Phase 1: the marked block inside a context file. Pure functions,
// no file system, so every rule here is tested on strings.
//
//   <!-- vibegraph:begin hash=<inputs> text=<body> -->
//   ...what readme sync wrote...
//   <!-- vibegraph:end -->
//
// - Nothing outside the markers is ever changed: a splice keeps every byte
//   before and after them.
// - `hash` covers the facts the block was rendered from (derived from the IR
//   and the stated rules). It is a hash of those facts, not of the raw IR, so an
//   edit that moves nothing the block says does not make it stale.
// - `text` covers the body as written. A body whose hash no longer matches was
//   edited by hand, and sync refuses to overwrite it without --force.
// - The cap counts the whole file in UTF-8 bytes. Whole units (a rule, a
//   section) are added in order until the next one would pass the cap; that unit
//   and every later one are refused and named in the block. Nothing is cut
//   inside a unit.

import { createHash } from "node:crypto";

export const BEGIN_PREFIX = "<!-- vibegraph:begin";
export const END = "<!-- vibegraph:end -->";
const BEGIN_RE = /<!-- vibegraph:begin(?: hash=([0-9a-f]{16}))?(?: text=([0-9a-f]{16}))? -->/g;

/** The bare marker pair `init --readme` writes: an empty block. */
export const EMPTY_BLOCK = `${BEGIN_PREFIX} -->\n${END}`;

export const hash16 = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
export const bytes = (s) => Buffer.byteLength(s, "utf-8");

/**
 * Find the one block in `text`.
 * Returns {state: "absent"} | {state: "multiple"} | {state: "broken", reason} |
 * {state: "found", start, end, inputs, textHash, body, eol}.
 * `start`/`end` bound the block from the begin marker to the end of the end marker.
 */
export function findBlock(text) {
  const begins = [...text.matchAll(BEGIN_RE)];
  const ends = text.split(END).length - 1;
  const loose = text.split(BEGIN_PREFIX).length - 1;
  if (!begins.length && !ends && !loose) return { state: "absent" };
  if (loose !== begins.length) return { state: "broken", reason: "a begin marker is malformed" };
  if (begins.length > 1 || ends > 1) return { state: "multiple" };
  if (!begins.length || !ends) return { state: "broken", reason: begins.length ? "the end marker is missing" : "the begin marker is missing" };
  const b = begins[0];
  const endAt = text.indexOf(END);
  if (endAt < b.index) return { state: "broken", reason: "the end marker comes before the begin marker" };
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  let inner = text.slice(b.index + b[0].length, endAt).replace(/\r\n/g, "\n");
  if (inner.startsWith("\n")) inner = inner.slice(1);
  if (inner.endsWith("\n")) inner = inner.slice(0, -1);
  return { state: "found", start: b.index, end: endAt + END.length, inputs: b[1] ?? null, textHash: b[2] ?? null, body: inner, eol };
}

/** Was the body changed since sync wrote it? An empty block with no hash is the one `init` writes. */
export function editedByHand(found) {
  if (!found.textHash) return found.body.trim() !== "";
  return hash16(found.body) !== found.textHash;
}

/** The block text for `body`, with both hashes, in the file's line ending. */
export function renderBlock(body, inputs, eol = "\n") {
  const head = `${BEGIN_PREFIX} hash=${inputs} text=${hash16(body)} -->`;
  return [head, body, END].join("\n").replace(/\n/g, eol);
}

/** `text` with its block replaced by `block`; every byte outside the markers kept. */
export function splice(text, found, block) {
  return text.slice(0, found.start) + block + text.slice(found.end);
}

/**
 * Fit units under the cap.
 * `outside` = the file's bytes outside the block. `units` = [{id, text}] in priority
 * order; each unit's text ends without a newline and units are joined by one.
 * `note(refused)` builds the line(s) naming what was refused (its size is reserved).
 * Returns {body, kept, refused}.
 */
export function fitUnits(units, { cap, outside, inputs = "0".repeat(16), note }) {
  const frame = bytes(renderBlock("", inputs));
  const total = (parts) => outside + frame + bytes(parts.join("\n"));
  const kept = [];
  let i = 0;
  for (; i < units.length; i++) {
    const rest = units.slice(i + 1);
    const tail = rest.length ? [note(rest)] : [];
    if (total([...kept, units[i].text, ...tail]) > cap) break;
    kept.push(units[i].text);
  }
  const refused = units.slice(i);
  const parts = refused.length ? [...kept, note(refused)] : kept;
  return { body: parts.join("\n"), kept: units.slice(0, i).map((u) => u.id), refused: refused.map((u) => u.id) };
}

/**
 * What changed between two bodies, by section: lines under each `##`/`###`
 * heading that were added or removed. Order is the new body's, then sections
 * only the old one had.
 */
export function bodyDiff(oldBody, newBody) {
  const sections = (body) => {
    const out = new Map();
    let at = "(top)";
    for (const line of body.split("\n")) {
      if (/^#{2,4} /.test(line)) { at = line.replace(/^#+ /, ""); if (!out.has(at)) out.set(at, []); continue; }
      if (!line.trim()) continue;
      if (!out.has(at)) out.set(at, []);
      out.get(at).push(line);
    }
    return out;
  };
  const a = sections(oldBody), b = sections(newBody);
  const names = [...b.keys(), ...[...a.keys()].filter((k) => !b.has(k))];
  const out = [];
  for (const name of names) {
    const was = a.get(name) ?? [], now = b.get(name) ?? [];
    const wasSet = new Set(was), nowSet = new Set(now);
    const added = now.filter((l) => !wasSet.has(l));
    const removed = was.filter((l) => !nowSet.has(l));
    if (added.length || removed.length) out.push({ section: name, added, removed });
  }
  return out;
}

/** The diff as text, one line a change. */
export function formatDiff(diff, indent = "  ") {
  return diff.flatMap((d) => [`${indent}${d.section}:`, ...d.removed.map((l) => `${indent}  removed: ${l}`), ...d.added.map((l) => `${indent}  added:   ${l}`)]).join("\n");
}

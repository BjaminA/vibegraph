// VALID CODE THE PINNED GRAMMAR STOPS ON (2026-11-27, from a field report: one
// line made thirteen stated rules unverifiable).
//
// The pinned TypeScript grammar reads an import type, `import("./r").T`, as a
// member of a call, and has no rule for what may follow one. So
//
//   def: import("./jobs").JobDef<any, any>;
//   rows: import("../server/coverage").PathCoverage[] | null;
//
// are parse ERRORS, the file is "partly read", and no rule that could be about
// a TypeScript file can be decided (check_coverage.ts). Both are valid
// TypeScript, and what they carry for the IR is the module they name: the type
// arguments and the `[]` carry nothing the IR keeps.
//
// The fix is the one mask.mjs and embedded_shell.mjs use: blank the span the
// grammar has no rule for at the SAME LENGTH, so every position still points
// into the text, and parse that. Two floors:
//   - only a source that parses WITH errors is ever touched;
//   - a repaired parse is kept only when it has FEWER errors (tried, and
//     dropped when it does not help), so a file is never read worse.
// `import("./r").then<T>(…)`, an expression, is why this is not a blind
// rewrite: it parses today, so it is never reached.

/** `import("…")` then one or more `.Name`: an import type's head. */
const HEAD = /\bimport\s*\(\s*(?:"[^"\n]*"|'[^'\n]*'|`[^`\n]*`)\s*\)(?:\s*\.\s*[A-Za-z_$][\w$]*)+/g;
const MAX_SPAN = 4000;

/** Index of the `>` that closes the `<` at `open`, or -1. Brackets nest; a
 *  string is skipped; `=>` is an arrow, not a closer. */
export function closingAngle(source, open) {
  const stack = ["<"];
  const pair = { ")": "(", "]": "[", "}": "{", ">": "<" };
  for (let i = open + 1; i < source.length && i - open < MAX_SPAN; i++) {
    const c = source[i];
    if (c === '"' || c === "'" || c === "`") {
      const end = source.indexOf(c, i + 1);
      if (end < 0) return -1;
      i = end;
    } else if (c === "(" || c === "[" || c === "{" || c === "<") {
      stack.push(c);
    } else if (c === ">" && source[i - 1] === "=") {
      // `=>`
    } else if (c === ")" || c === "]" || c === "}" || c === ">") {
      if (stack[stack.length - 1] !== pair[c]) return -1;
      stack.pop();
      if (!stack.length) return i;
    } else if (c === ";" && stack.length === 1) {
      return -1; // a statement ended before the arguments closed: not type arguments
    }
  }
  return -1;
}

const EMPTY_INDEX = /^\[[ \t]*\]/;

/** `source` with what follows every import type blanked at the same length
 *  (newlines kept): its type arguments `<…>` and any `[]` after it (an array
 *  of the type, which the grammar reads as an index with nothing in it). And
 *  how many import types were touched. */
export function maskImportTypeArgs(source) {
  let out = source;
  let masked = 0;
  const blank = (from, to) => {
    out = out.slice(0, from) + source.slice(from, to + 1).replace(/[^\n]/g, " ") + out.slice(to + 1);
  };
  HEAD.lastIndex = 0;
  for (let m; (m = HEAD.exec(source)); ) {
    let at = m.index + m[0].length;
    let touched = false;
    for (;;) {
      while (source[at] === " " || source[at] === "\t") at += 1;
      if (source[at] === "<") {
        const close = closingAngle(source, at);
        if (close < 0) break;
        blank(at, close);
        at = close + 1;
        touched = true;
      } else if (source[at] === "[" && EMPTY_INDEX.test(source.slice(at, at + 16))) {
        const close = source.indexOf("]", at);
        blank(at, close);
        at = close + 1;
        touched = true;
      } else break;
    }
    if (touched) masked += 1;
    HEAD.lastIndex = at;
  }
  return { text: out, masked };
}

/** A raw control character (a NUL-like byte used as a key separator inside a
 *  template string) is valid JavaScript the grammar stops on: `?` in its place. */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
export const maskControlChars = (source) => source.replace(CONTROL, "?");

import { parseErrorCount } from "../parse_errors.mjs";
export { parseErrorCount };

/** A bare `&` in JSX text (`Accept & build`) is what TypeScript accepts and
 *  the grammar stops on. Between spaces it becomes `+`: text in JSX, and in an
 *  expression still one binary operator between the same operands (the IR
 *  keeps no operator), so a file with both reads whole. */
export const maskBareAmpersand = (source) => source.replace(/ & /g, " + ");

/** 2026-11-28, the same field project on 0.58.1: a CALL's type arguments that
 *  hold an import type, followed by an empty argument list,
 *
 *    const actual = await importOriginal<typeof import("node:crypto")>();
 *
 *  (the usual way a test mock keeps the real module) are a parse error in the
 *  pinned grammar. The type arguments carry nothing the IR keeps, so they are
 *  blanked at the same length. Only type arguments that sit directly after a
 *  name, hold `import(` and are followed by `(` are touched. */
const NAME_THEN_ANGLE = /[\w$]</g;
export function maskCallImportTypeArgs(source) {
  let out = source;
  let masked = 0;
  NAME_THEN_ANGLE.lastIndex = 0;
  for (let m; (m = NAME_THEN_ANGLE.exec(source)); ) {
    const open = m.index + 1;
    const close = closingAngle(source, open);
    if (close < 0) continue;
    if (!/\bimport\s*\(/.test(source.slice(open, close))) continue;
    let at = close + 1;
    while (source[at] === " " || source[at] === "\t") at += 1;
    if (source[at] !== "(") continue;
    out = out.slice(0, open) + source.slice(open, close + 1).replace(/[^\n]/g, " ") + out.slice(close + 1);
    masked += 1;
    NAME_THEN_ANGLE.lastIndex = close + 1;
  }
  return { text: out, masked };
}

/** A comparison the grammar takes for type arguments. In
 *
 *    low: m.total < 0,
 *    high: v > (m.assets || 0) * 3,
 *
 *  the `<` … `>` pair, with a `(` after it, is read as `total<…>(…)`, a call
 *  with type arguments, and everything between is an error. TypeScript reads
 *  two comparisons. A `<` between spaces becomes `+`: still one binary operator
 *  between the same operands (the IR keeps no operator, and node text is cut
 *  from the real source), so no pair is left to misread. Type arguments are
 *  not written with a space on both sides of `<`; where some are, the repaired
 *  parse has more errors and is dropped. */
export const maskSpacedLessThan = (source) => source.replace(/ < /g, " + ");

const REPAIRS = [
  (text) => (text.includes("import") ? maskImportTypeArgs(text).text : text),
  (text) => (text.includes("import") ? maskCallImportTypeArgs(text).text : text),
  maskControlChars,
  maskBareAmpersand,
  maskSpacedLessThan,
];

/** Parse `source`. When it has errors, try each repair in turn on top of the
 *  last one kept, and keep a repaired parse only when it has FEWER errors. */
export function parseTs(parser, source) {
  let tree = parser.parse(source);
  if (!tree.rootNode.hasError) return tree;
  let text = source;
  let errors = parseErrorCount(tree);
  for (const repair of REPAIRS) {
    const next = repair(text);
    if (next === text) continue;
    const better = parser.parse(next);
    const n = parseErrorCount(better);
    if (n < errors) { tree = better; text = next; errors = n; }
    if (!errors) break;
  }
  return tree;
}

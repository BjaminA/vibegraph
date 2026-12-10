// WHAT A BOX'S OWN FILES SAY THEY ARE (2026-12-10). A source file usually
// opens by saying what it is for ("The text reader, off the page's thread: …"), and
// the map's card said only what the box calls. The card now opens with that
// sentence, as written, with its file: zero tokens, and it cannot go stale
// because it is read when the map is sent.
//
// TRANSPORT ONLY (operation_vocab.ts withProjectWords): it rides the GUI's
// copy of the model and is never in an export, an MCP answer or a hook. A
// model that wants the header opens the file.
//
// A box of many files has no one sentence (a library of 120 modules), so it
// gets none: the Brief's purpose line or a scope speaks for it.

import type { ArchModelRecord } from "../shared/protocol.ts";
import { languageForPath } from "../shared/languages.ts";
import { headerOf } from "./rule_harvest.ts";

export const ABOUT_MAX_FILES = 3;
const MAX_TEXT = 200;
/** Header lines about the file's handling, not its purpose. */
const HOUSEKEEPING = /^(?:copyright\b|©|\(c\)|SPDX|licen[cs]ed?\b|all rights reserved|eslint|prettier|@ts-|tslint|biome|jshint|istanbul|c8 ignore|-\*-|coding[:=]|vim?:|shellcheck|pylint|flake8|noqa|type: ignore|@(?:license|preserve|jsx|flow|format|generated)|auto-?generated|do not edit)/i;

/** The first sentence of a file's leading comment, or null. */
export function firstSentence(src: string, language: string | undefined): { text: string; line: number } | null {
  const lines = headerOf(src, language).filter((l) => !HOUSEKEEPING.test(l.text));
  if (!lines.length) return null;
  const para = [lines[0]];
  for (let i = 1; i < lines.length && lines[i].line === lines[i - 1].line + 1; i++) para.push(lines[i]); // a blank line ends it
  const whole = para.map((l) => l.text).join(" ").replace(/\s+/g, " ").trim();
  if (!/[A-Za-z]{2,}.*\s.*[A-Za-z]{2,}/.test(whole)) return null; // a rule of dashes, a lone file name
  let end = whole.length;
  for (const m of whole.matchAll(/[.!?](?=\s)/g)) {
    if (/\b(?:e\.g|i\.e|etc|vs|cf|no|approx)\.$/i.test(whole.slice(0, m.index! + 1))) continue;
    end = m.index! + 1;
    break;
  }
  const s = whole.slice(0, end);
  return { text: s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT).replace(/\s+\S*$/, "")} …` : s, line: lines[0].line };
}

export function boxAbout(model: ArchModelRecord, readLines: (file: string) => string[] | null): ArchModelRecord["about"] {
  const out: NonNullable<ArchModelRecord["about"]> = {};
  for (const n of model.nodes) {
    if (n.kind !== "cluster" && n.kind !== "hub") continue;
    const files = [...new Set((n.entryPoints ?? []).map((ep) => ep.replace(/:[^:]*$/, "")))];
    if (!files.length || files.length > ABOUT_MAX_FILES) continue;
    const said = files.flatMap((file) => {
      const src = readLines(file);
      const s = src ? firstSentence(src.join("\n"), languageForPath(file)?.id) : null;
      return s ? [{ file, ...s }] : [];
    });
    if (said.length) out[n.id] = said;
  }
  return Object.keys(out).length ? out : undefined;
}

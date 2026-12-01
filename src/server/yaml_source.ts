// YAML read with its lines kept (2026-10-30). The deployment readers were
// line-oriented because "a parser returns a tree with the line numbers gone,
// and a fact without its line is not evidence" (infra_manifests.ts). This one
// does not lose them: every node keeps its source range, a LineCounter turns
// a range into a line, a block scalar keeps the source line of each of its
// lines, and `<<: *anchor` merges are followed (a merged key's line is where
// the anchor wrote it). Bundled with the package (`yaml`, ISC), never a
// dependency the install fetches.

import { LineCounter, isAlias, isMap, isPair, isScalar, isSeq, parseAllDocuments, type Document, type Node, type Pair, type Scalar } from "yaml";

export type YamlNode = Node | null | undefined;

export interface YamlSource {
  text: string;
  /** the documents of the stream that parsed cleanly; one with an error is left out, never guessed */
  docs: Document.Parsed[];
  /** documents the stream held that did not parse (templated YAML, a Helm chart) */
  failed: number;
  lineOf(node: YamlNode): number;
}

export function readYaml(text: string): YamlSource {
  const lc = new LineCounter();
  let all: Document.Parsed[] = [];
  try { all = [...parseAllDocuments(text, { lineCounter: lc })] as Document.Parsed[]; } catch { all = []; }
  const docs = all.filter((d) => !d.errors.length);
  return { text, docs, failed: all.length - docs.length, lineOf: (n) => (n?.range ? lc.linePos(n.range[0]).line : 0) };
}

/** A node with an alias followed to what it names. */
export function deref(src: YamlSource, doc: Document.Parsed, n: YamlNode): YamlNode {
  if (isAlias(n)) { try { return (n as unknown as { resolve(d: Document.Parsed): Node | undefined }).resolve(doc) ?? null; } catch { return null; } }
  return n;
}

export interface YamlEntry { key: string; keyNode: Scalar; value: YamlNode; line: number }

/** A mapping's entries in source order, `<<` merges expanded (a key written
 *  here wins over the one it would merge in, as YAML says). */
export function entries(src: YamlSource, doc: Document.Parsed, n: YamlNode, depth = 0): YamlEntry[] {
  const m = deref(src, doc, n);
  if (!isMap(m) || depth > 8) return [];
  const own: YamlEntry[] = [], merged: YamlEntry[] = [];
  for (const p of m.items as Pair[]) {
    if (!isPair(p) || !isScalar(p.key)) continue;
    const key = String((p.key as Scalar).value);
    if (key === "<<") {
      const from = deref(src, doc, p.value as YamlNode);
      for (const one of isSeq(from) ? from.items : [from]) merged.push(...entries(src, doc, one as YamlNode, depth + 1));
      continue;
    }
    own.push({ key, keyNode: p.key as Scalar, value: deref(src, doc, p.value as YamlNode), line: src.lineOf(p.key as Node) });
  }
  const mine = new Set(own.map((e) => e.key));
  return [...own, ...merged.filter((e) => !mine.has(e.key))];
}

export function get(src: YamlSource, doc: Document.Parsed, n: YamlNode, key: string): YamlEntry | undefined {
  return entries(src, doc, n).find((e) => e.key === key);
}

export function items(src: YamlSource, doc: Document.Parsed, n: YamlNode): Node[] {
  const s = deref(src, doc, n);
  return isSeq(s) ? (s.items as Node[]).map((x) => deref(src, doc, x)).filter((x): x is Node => !!x) : [];
}

/** A scalar's value as text (a number or a boolean as YAML wrote it); null for anything else. */
export function str(n: YamlNode): string | null {
  if (!isScalar(n) || n.value === null || n.value === undefined) return null;
  return typeof n.source === "string" && typeof n.value !== "string" ? n.source : String(n.value);
}

export interface TextLines { text: string; line: number; lines: Array<{ text: string; line: number }> }

/** A scalar's text with the source line of each of its lines. A block scalar
 *  (`run: |`) is read from the source itself, so a folded one maps too; its
 *  lines lose only the block's own indent. */
export function textLines(src: YamlSource, n: YamlNode): TextLines | null {
  if (!isScalar(n) || n.value === null || n.value === undefined || !n.range) return null;
  const text = String(n.value);
  const line = src.lineOf(n);
  if (n.type === "BLOCK_LITERAL" || n.type === "BLOCK_FOLDED") {
    const body = src.text.slice(n.range[0], n.range[1]).split(/\r?\n/).slice(1);
    const indent = Math.min(...body.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length), Infinity);
    const cut = Number.isFinite(indent) ? indent : 0;
    const lines = body.map((l, i) => ({ text: l.slice(cut), line: line + 1 + i })).filter((l, i, a) => l.text.trim() || a.slice(i + 1).some((x) => x.text.trim()));
    return { text, line: line + 1, lines };
  }
  return { text, line, lines: text.split(/\r?\n/).map((t, i) => ({ text: t, line: line + i })) };
}

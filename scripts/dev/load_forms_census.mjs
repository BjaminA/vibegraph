// Dev tool (2026-11-29): which import nodes a tree gains from the load forms
// the builder reads since that date. Prints each import node that is not a
// plain `import` statement or a `const … = require/import(…)` declaration.
//   node scripts/dev/load_forms_census.mjs <root> [--list]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildFromSource } from "../frontends/jsts/builder.mjs";

const root = process.argv[2] ?? ".";
const list = process.argv.includes("--list");
const files = execFileSync("git", ["-C", root, "ls-files"], { encoding: "utf-8", maxBuffer: 1 << 28 }).split("\n")
  .filter((f) => /\.(ts|tsx|mts|cts|mjs|cjs)$/.test(f) && !/\.d\.ts$/.test(f));
let scanned = 0, gained = 0, typeOnly = 0;
const byForm = {};
for (const f of files) {
  let src;
  try { src = readFileSync(join(root, f), "utf-8"); } catch { continue; }
  scanned += 1;
  const { ir } = await buildFromSource(src, "m", f.endsWith(".tsx") ? "tsx" : "ts");
  const lines = src.split("\n");
  for (const n of ir.nodes) {
    if (n.type !== "import_from") continue;
    const text = lines.slice(n.line - 1, n.endLine).join(" ");
    if (/^\s*(export\s+)?(import\b(?!\s*\()|export\b)/.test(lines[n.line - 1] ?? "")) continue;
    if (/^\s*(export\s+)?(const|let|var)\b[^=]*=\s*(await\s+)?(require|import)\s*\(/.test(text)) continue;
    gained += 1;
    if (n.typeOnly) typeOnly += 1;
    const form = n.names.length === 0 ? "no name bound" : /^\s*\(?\s*[{\w]/.test(lines[n.line - 1] ?? "") && !/^\s*(const|let|var)\b/.test(lines[n.line - 1] ?? "") ? "assigned later" : "other declaration";
    byForm[form] = (byForm[form] ?? 0) + 1;
    if (list) console.log(`${f}:${n.line}  ${n.module}  [${form}${n.typeOnly ? ", type" : ""}]  ${(lines[n.line - 1] ?? "").trim().slice(0, 90)}`);
  }
}
console.log(JSON.stringify({ scanned, gained, typeOnly, byForm }));

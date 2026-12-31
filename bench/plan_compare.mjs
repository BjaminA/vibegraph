// h034 step 3: before against after. Prints counts, and the falsifier's two clauses.
//   node bench/plan_compare.mjs <before.json> <after.json> [<before.json> <after.json> …]   (one pair per repository)
import { readFileSync } from "node:fs";
const files = process.argv.slice(2), all = [];
for (let i = 0; i < files.length; i += 2) {
  const [b, a] = [files[i], files[i + 1]].map((f) => JSON.parse(readFileSync(f, "utf8")));
  const key = (r) => `${r.number} ${r.reading}`, after = new Map(a.map((r) => [key(r), r]));
  if (a.length !== b.length || b.some((r) => !after.has(key(r)))) throw new Error("the two runs hold different tasks");
  all.push(...b.map((r) => ({ reading: r.reading, b: r, a: after.get(key(r)) })));
}
for (const reading of ["title", "title and body"]) {
  const r = all.filter((x) => x.reading === reading);
  const of = (s) => { const right = r.reduce((n, x) => n + x[s].right.length, 0), wrong = r.reduce((n, x) => n + x[s].wrong, 0); return { empty: r.filter((x) => !x[s].packets).length, right, wrong, perRight: right ? +(wrong / right).toFixed(2) : null }; };
  const lost = r.filter((x) => x.b.packets && x.b.right.some((f) => !x.a.right.includes(f)));
  console.log(JSON.stringify({ reading, tasks: r.length, before: of("b"), after: of("a"), plansChanged: r.filter((x) => JSON.stringify([x.b.right, x.b.wrong, x.b.packets]) !== JSON.stringify([x.a.right, x.a.wrong, x.a.packets])).length,
    plansThatLostARightFile: lost.length }), lost.map((x) => x.b.number).join(" "));
}

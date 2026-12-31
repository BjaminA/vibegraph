// h034 step 2: plans over the frozen facts. Rules: bench/hypotheses/h034-empty-plans.md.
//   node --experimental-strip-types --no-warnings bench/plan_measure.mjs <facts dir> <VibeGraph checkout> <out.json>
// Prints counts only; the per-task rows (which may quote a private project's names) go to <out.json>, never into the repository.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join, resolve } from "node:path";
import { causeOf } from "./plan_causes.mjs";

const [dir, vg, out] = process.argv.slice(2);
const { planWork } = await import(join(resolve(vg), "src/server/plan_work.ts"));
const noSkill = (id) => ({ exists: false, key: "", entryPointId: id });
const rows = [];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".json.gz")).sort((a, b) => parseInt(b) - parseInt(a))) {
  const d = JSON.parse(gunzipSync(readFileSync(join(dir, f))).toString());
  const changed = new Set(d.changed);
  for (const [reading, task] of [["title", d.title], ["title and body", `${d.title}\n\n${d.body}`]]) {
    const plan = planWork({ task, threads: d.threads, entryPoints: d.entryPoints, skillFor: noSkill });
    const named = new Set(plan.packets.flatMap((p) => p.filesReached));
    const right = [...named].filter((x) => changed.has(x));
    const cause = causeOf(task, d);
    rows.push({ number: d.number, reading, packets: plan.packets.length, right, wrong: named.size - right.length,
      changed: changed.size, cause: cause.cause, names: cause.names, matchedOn: [...new Set(plan.packets.flatMap((p) => p.matchedOn))] });
  }
}
writeFileSync(out, JSON.stringify(rows, null, 1));
for (const reading of ["title", "title and body"]) {
  const r = rows.filter((x) => x.reading === reading), sum = (k) => r.reduce((n, x) => n + k(x), 0);
  const empty = r.filter((x) => !x.packets), by = {};
  for (const x of empty) by[x.cause] = (by[x.cause] ?? 0) + 1;
  const right = sum((x) => x.right.length), wrong = sum((x) => x.wrong);
  console.log(`${reading}: ${r.length} tasks, ${empty.length} empty ${JSON.stringify(by)}; right ${right} of ${sum((x) => x.changed)}, wrong ${wrong}, wrong per right ${(wrong / right).toFixed(1)}`);
}

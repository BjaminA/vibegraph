// Builds the GDScript fixture through regen_polyglot and writes its two
// snapshots BESIDE the fixture folder (inside it they would be project files).
// `snapshots(root)` is what test/gdscript.test.mjs compares with.
import { writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { buildPolyglotEnvelope } from "./regen_polyglot.mjs";

export function snapshots(root) {
  const built = buildPolyglotEnvelope(resolve(root), { skipSystem: true, testThreads: "full" });
  const files = Object.fromEntries(Object.entries(built.envelope.files).filter(([, ir]) => ir.language === "gdscript"));
  const { entryPoints, threads } = built.envelope;
  const text = (x) => JSON.stringify(x, null, 2).replaceAll(resolve(root), "<root>") + "\n";
  return { built, ir: text(files), threads: text({ entryPoints: entryPoints.filter((e) => files[e.file]), threads: threads.filter((t) => files[t.seed?.file]) }) };
}

if (process.argv[1] && basename(process.argv[1]) === "regen_gdscript.mjs") {
  const root = process.argv[2];
  const s = snapshots(root);
  writeFileSync(`${root}.ir.json`, s.ir);
  writeFileSync(`${root}.threads.json`, s.threads);
}

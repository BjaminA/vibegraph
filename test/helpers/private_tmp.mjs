// A PRIVATE TEMPORARY FOLDER FOR A TEST. Building an envelope, and copying a
// project for a run, first clear what killed VibeGraph runs left in the
// temporary folder (scripts/temp_files.mjs). In a test that would be the
// person's real one. Importing this file gives the test process, and every
// program it starts, a folder of its own, removed when the process ends.
//
// Import it before anything else: a module may read the folder as it loads.
//
//   import "./helpers/private_tmp.mjs";
//
// Three suites do the same inline, because the review runs each of them alone on
// an older commit without this file: envelope_cache, killed_runs and
// python_forward_refs.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const PRIVATE_TMP = mkdtempSync(join(tmpdir(), "vg-test-"));
for (const k of ["TMPDIR", "TMP", "TEMP"]) process.env[k] = PRIVATE_TMP;
process.on("exit", () => {
  // a server that is still ending may write once more
  try { rmSync(PRIVATE_TMP, { recursive: true, force: true, maxRetries: 3 }); } catch { /* one test's own folder is left */ }
});

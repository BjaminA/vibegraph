// M-RUN2.2 — a throwaway full copy of the analyzed project for SYNTHETIC
// runs. Consent to run made-up inputs means "run it", never "run it on my
// real files": any run whose premise includes a synthesized artifact beyond
// literal args (an example instance today; example data files next) executes
// against this copy, so even a consented effectful path cannot touch the
// real tree. Plain SM1/SM2 runs keep the fast in-place path — their
// clean-tree property is separately proven (run_to_node.test.mjs).
//
// Same copy recipe as the changeset check sandbox (changesetProposeCore,
// server.ts) — kept as its own small module here rather than refactoring
// that proven path; if a THIRD sandbox consumer appears, consolidate.

import * as fs from "fs";
import * as path from "path";
import { ownedFolder } from "../../../scripts/temp_files.mjs";

export { ownedFolder };

export interface RunSandbox {
  root: string;
  dispose(): void;
}

/** `example`: the consented example file (M-RUN2.3), which exists ONLY in the
 *  copy. A copy that cannot be finished is removed before the error is thrown:
 *  the caller never gets a `dispose` to call. The folder's
 *  name carries its owner, so a killed server's copy goes at a later sweep. */
export function makeRunSandbox(projectRoot: string, example?: { rel: string; content: string }): RunSandbox {
  const root = ownedFolder("run-sandbox");
  const dispose = () => {
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best-effort */ }
  };
  try {
    fs.cpSync(projectRoot, root, {
      recursive: true,
      filter: (src) => !src.includes(`${path.sep}.git`),
    });
    if (example) {
      const dst = path.join(root, example.rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, example.content, "utf-8");
    }
  } catch (e) {
    dispose();
    throw e;
  }
  return { root, dispose };
}

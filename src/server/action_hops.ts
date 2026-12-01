// A workflow step's `uses: ./path` runs the composite action at that path
// (2026-10-30): a `command` hop from the workflow's thread to the action's
// (both read as bash, scripts/frontends/embedded_shell.mjs). The path is the
// repository's, as GitHub resolves it. A `uses:` naming a JavaScript or a
// Docker action, or a folder the walk did not read, is unmatched, said so.

import type { CrossingRecord, CrossingTargetRecord } from "../shared/protocol.ts";

interface FileLike { embedded?: { uses?: Array<{ job: string; step: number; line: number; ref: string }> } }
interface EntryLike { id: string; framework?: string | null }

export function actionHops(files: Readonly<Record<string, FileLike>>, ep: string, seedFile: string, entriesByFile: ReadonlyMap<string, readonly EntryLike[]>): CrossingRecord[] {
  const out: CrossingRecord[] = [];
  for (const u of files[seedFile]?.embedded?.uses ?? []) {
    const dir = u.ref.replace(/^\.\//, "").replace(/\/+$/, "");
    const targets: CrossingTargetRecord[] = [];
    for (const f of [`${dir}/action.yml`, `${dir}/action.yaml`]) {
      const e = files[f] ? (entriesByFile.get(f) ?? [])[0] : undefined;
      if (e) targets.push({ entryPointId: e.id, route: f, method: "uses", ...(e.framework ? { framework: e.framework } : {}) });
    }
    out.push({
      kind: "command", entryPointId: ep, file: seedFile, nodeId: "module", line: u.line, callee: "uses", path: u.ref, method: null,
      targets, confidence: targets.length ? "path" : "unmatched",
      note: targets.length
        ? `step ${u.step} of ${u.job} uses the composite action at ${u.ref}`
        : `step ${u.step} of ${u.job} uses ${u.ref}, which is not a composite action the walk read (a JavaScript or Docker action, or a folder left out)`,
    });
  }
  return out;
}

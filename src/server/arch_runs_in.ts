// THE BROWSER HALF OF A WEB APP, ON THE MAP (2026-10-28, from a field review:
// a Next.js app's calls from its users' tabs to a platform were drawn as the
// server process's, so the real trust boundary, an untrusted browser holding
// its own identity and talking to the platform directly, was not on the map).
// A call or a hop whose call site runs only in the browser (runs_in.ts) leaves
// from a second box, `<cluster>:browser`, beside the cluster it was found on;
// that cluster is then marked as the server half. Only the calls the code makes
// are drawn: nothing joins the two halves unless a crossing does (a `fetch` of
// one of the app's own routes).

import type { ArchModelRecord, ArchNodeRecord } from "../shared/protocol.ts";
import type { RunsIn } from "./runs_in.ts";

const MAX_REFS = 8;

export function browserHalves(placeOf: (file: string) => RunsIn | undefined) {
  const halves = new Map<string, { cid: string; files: Set<string>; threads: Set<string> }>();
  return {
    /** the box a call written in `file` leaves from */
    boxFor(cid: string, file: string | null | undefined, ep: string): string {
      if (!file || placeOf(file) !== "browser") return cid;
      const id = `${cid}:browser`;
      const h = halves.get(id) ?? halves.set(id, { cid, files: new Set(), threads: new Set() }).get(id)!;
      h.files.add(file);
      h.threads.add(ep);
      return id;
    },
    /** the browser boxes the calls named, beside their clusters */
    addTo(model: ArchModelRecord): ArchModelRecord {
      if (!halves.size) return model;
      const nodes = [...model.nodes];
      for (const [id, h] of [...halves].sort((a, b) => a[0].localeCompare(b[0]))) {
        const i = nodes.findIndex((n) => n.id === h.cid);
        if (i < 0) continue;
        const base = nodes[i];
        nodes[i] = { ...base, runsIn: "server", sublabel: `${base.sublabel} · server half` };
        const files = [...h.files].sort();
        const half: ArchNodeRecord = {
          id, kind: "cluster", label: `${base.label} · browser`,
          sublabel: `runs in the browser · ${files.length} file${files.length === 1 ? " makes" : "s make"} calls`,
          category: "frontend", source: "derived", runsIn: "browser", splitFrom: h.cid,
          ...(base.family ? { family: base.family } : {}), ...(base.root !== undefined ? { root: base.root } : {}),
          entryPoints: [], frameworks: base.frameworks ?? [], files: files.length,
          threads: [...h.threads].sort(), refs: files.slice(0, MAX_REFS).map((f) => ({ file: f, text: "runs in the browser" })),
          notes: ["The calls here are made from the user's tab: the user can change what they send and when. Placed from \"use client\" and the imports from it (runs-in)."],
        };
        nodes.splice(i + 1, 0, half);
      }
      return { ...model, nodes };
    },
  };
}

// `exposure [<root>] [--json]` (2026-10-23): every server a program starts,
// who can reach it, what guards it, what its handlers reach
// (src/server/listeners.ts, src/server/exposure.ts). Zero tokens. Exit 1 when
// a server is exposed beyond loopback, reaches something privileged and has no
// authentication guard before its handlers, else 0, so a CI job can gate on it.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadEnvelope } from "../quality_check.mjs";
import { pipelineHere } from "./pipeline.mjs";
import { exposureReport, formatExposureMd, statedGuards } from "../../src/server/exposure.ts";
import { resolveBindings } from "../../src/shared/bindings.ts";
import { readEnvDeclarations } from "../../src/server/env_declarations.ts";
import { loadConstraints } from "../../src/server/constraint_store.ts";
import { listSpecs } from "../../src/server/software_store.ts";
import { loadArchStore } from "../../src/server/arch_store.ts";

export const EXPOSURE_USAGE = `exposure [<root>] [--json]     every server a program starts: where it binds (the code's default and the deploys'
                                  values), what guards its routes, CORS, what its handlers reach (zero tokens;
                                  exit 1 when one is exposed beyond loopback, privileged and unguarded)`;

/** The report for a root, with the project's own gates and configuration. */
export function exposureFor(root, envelope) {
  const bindings = resolveBindings(envelope.files, readEnvDeclarations(root));
  const constraints = existsSync(join(root, ".vibegraph", "constraints.json")) ? loadConstraints(root) : [];
  // 2026-10-29: a server is named as the map names it, a stated box name included
  let names = {};
  try { names = loadArchStore(root).names ?? {}; } catch { names = {}; }
  return exposureReport(envelope, { bindings, guards: statedGuards(constraints, listSpecs(root)), root, names });
}

export function runExposure(args) {
  const json = args.includes("--json");
  const root = resolve(args.find((a) => !a.startsWith("--")) ?? ".");
  const { envelope } = loadEnvelope(root, null, pipelineHere(root), { cache: true });
  const report = exposureFor(root, envelope);
  const high = report.findings.filter((f) => f.severity === "high").length;
  return { exitCode: high ? 1 : 0, text: json ? `${JSON.stringify(report, null, 2)}\n` : formatExposureMd(report) };
}

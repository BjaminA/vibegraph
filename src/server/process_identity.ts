// WHICH PROCESS A SERVER IS, NAMED AS THE ARCHITECTURE NAMES IT (2026-10-29,
// from a field review: `exposure` called a Next.js app after its first route
// file, `…/app/api/…/route.ts:20`, while the architecture called the same
// process "Next.js app · <package>"; two lenses, two names, one process). A server's file is placed in the cluster arch_model.ts would put it
// in, by the same rule: its entry point's family under its nearest package
// root; a listening file with no routes, in a package holding several entry
// points of that family, is its own process box (`<file> (<folder>)`); a file
// with routes stays in its framework's box. A name a person stated
// for that box (.vibegraph/architecture.json `names`) wins, as on the map.
// arch_model.ts stays the authority; test:process-identity pins the two to
// the same answer on the fixtures.

import type { EntryPoint } from "../shared/protocol.ts";
import { familyOf, packageRootOf } from "./arch_model.ts";

export interface ProcessIdentity { id: string; label: string; source: "stated" | "derived" }

export function processIdentities(input: {
  entryPoints: readonly EntryPoint[];
  manifestDirs: string[];
  languageOf?: (file: string) => string | null;
  /** stated box names, by box id */
  names?: Readonly<Record<string, string>>;
}): (file: string, framework: string) => ProcessIdentity | undefined {
  const lang = input.languageOf ?? (() => null);
  const keyOf = (e: EntryPoint) => {
    const fam = familyOf(e, lang(e.file));
    if (!fam) return null;
    const root = packageRootOf(e.file, input.manifestDirs);
    return { id: `cluster:${fam.family}:${root || "."}`, root, fam };
  };
  const perKey = new Map<string, number>();
  for (const e of input.entryPoints) { const k = keyOf(e); if (k) perKey.set(k.id, (perKey.get(k.id) ?? 0) + 1); }
  // a file with ROUTES is its framework's API box, never a process box of its own (arch_model.ts)
  const routed = new Set(input.entryPoints.filter((e) => e.kind === "route").map((e) => e.file));
  const base = (f: string) => f.split("/").pop()!.replace(/\.[^.]+$/, "");
  const named = (id: string, label: string): ProcessIdentity => (input.names?.[id] ? { id, label: input.names[id], source: "stated" } : { id, label, source: "derived" });
  return (file, framework) => {
    if (framework === "next") {
      // every route of a Next app is one entry point of the web family: the app is its package's web box
      const root = packageRootOf(file, input.manifestDirs);
      return named(`cluster:web:${root || "."}`, root ? `Next.js app · ${root}` : "Next.js app");
    }
    const e = input.entryPoints.find((x) => x.file === file && x.kind !== "test");
    const k = e ? keyOf(e) : null;
    if (!e || !k) return undefined;
    if (!routed.has(file) && (perKey.get(k.id) ?? 0) > 1) {
      const dir = file.split("/").slice(0, -1).join("/");
      return named(`cluster:process:${k.root || "."}:${base(file)}`, `${base(file)} (${dir || "."})`);
    }
    return named(k.id, k.root ? `${k.fam.label} · ${k.root}` : k.fam.label);
  };
}

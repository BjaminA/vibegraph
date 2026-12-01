// What where-code-runs makes checkable with no rule stated (2026-10-28, the
// neighbours a field review named for runs_in.ts):
//   - a module that says it is server-only, imported along a chain from
//     browser code (Next.js refuses to build it; any other bundler ships it);
//   - browser code reading an environment variable the browser never gets:
//     bundlers give browser code only their public names (NEXT_PUBLIC_,
//     VITE_, …), so it is undefined there, or, where a bundler does inline
//     it, its value ships to every visitor;
//   - a public variable whose name says it is a secret: inlined into the
//     bundle, readable by anyone who opens the page.
// Each is said as a place to look; none is proof.

import { placementWhy, type RunsInReport } from "./runs_in.ts";

export interface RunsInFinding {
  kind: "server-only-in-browser" | "env-in-browser" | "public-secret";
  severity: "high" | "review";
  file: string;
  line: number | null;
  title: string;
  evidence: string[];
}

const PUBLIC = /^(NEXT_PUBLIC_|VITE_|REACT_APP_|PUBLIC_|EXPO_PUBLIC_|GATSBY_|NUXT_PUBLIC_)/;
const AMBIENT = new Set(["NODE_ENV"]);
const SECRET = /(SECRET|PASSWORD|PASSWD|PRIVATE_KEY|PRIVATE|TOKEN|CREDENTIAL)/;

interface IrLike { envReads?: Array<{ name: string; line: number }> }

export function runsInFindings(files: Record<string, IrLike>, r: RunsInReport): RunsInFinding[] {
  const out: RunsInFinding[] = [];
  for (const s of r.serverOnlyInBrowser) {
    out.push({
      kind: "server-only-in-browser", severity: "review", file: s.file, line: null,
      title: `\`${s.file}\` says it is server-only, and browser code imports it`,
      evidence: [`imported along ${s.chain.map((f) => `\`${f}\``).join(" → ")}`, "Next.js refuses to build this; another bundler would send the module to the browser"],
    });
  }
  for (const [file, p] of Object.entries(r.byFile)) {
    if (p.where !== "browser") continue;
    for (const e of files[file]?.envReads ?? []) {
      if (PUBLIC.test(e.name) || AMBIENT.has(e.name)) continue;
      out.push({
        kind: "env-in-browser", severity: "review", file, line: e.line,
        title: `browser code reads \`${e.name}\`, which the browser never gets`,
        evidence: [
          `\`${file}\` runs in the browser: ${placementWhy(r, file, "browser")}`,
          `bundlers give browser code only their public names (NEXT_PUBLIC_, VITE_, …): \`${e.name}\` is undefined there, or, where a bundler inlines it, its value is sent to every visitor`,
        ],
      });
    }
  }
  const seen = new Set<string>();
  for (const [file, ir] of Object.entries(files)) {
    for (const e of ir.envReads ?? []) {
      if (!PUBLIC.test(e.name) || !SECRET.test(e.name.replace(PUBLIC, "")) || seen.has(e.name)) continue;
      seen.add(e.name);
      out.push({
        kind: "public-secret", severity: "review", file, line: e.line,
        title: `\`${e.name}\` is public, and its name says it is a secret`,
        evidence: ["a public variable is written into the browser bundle when it is built: anyone who opens the page can read it", "a publishable value named like a secret is worth renaming; a real secret belongs on the server"],
      });
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));
}

// WHAT VALUE A CONFIGURED NAME HAS (2026-10-23, from a field review: a
// server's launch command, its bind host and its port all came from the
// environment. VibeGraph read the env files and the deploy workflows, but
// never put their values back into the code facts, so the edge from the web
// app to the server it spawns was missing, and the code's `0.0.0.0` default,
// which disagreed with the `127.0.0.1` a deploy step wrote, went unnoticed).
//
// One resolver. A name's possible values come from:
//   - the CODE's default at each read (`process.env.HOST || "0.0.0.0"`,
//     `getenv("PORT", "8080")`, `${HOST:-localhost}`; envReads.default);
//   - every DECLARATION that sets it (env_declarations.ts: compose, Dockerfile,
//     systemd, pm2, k8s, a workflow's env or a heredoc it writes into a file);
//     an example file's value documents a setting, and is said as such.
// Every value keeps where it came from, and when they disagree that is the
// finding: which one a process gets depends on what its deploy sets. A
// `.env` file is never read (it holds secrets); one a deploy step writes is
// seen in the step that writes it. Values are kept only for keys that say
// where something runs or connects (env_declarations.ts keptValue).

/** A declaration (src/server/env_declarations.ts EnvDeclarationRecord): the fields read here. */
interface DeclarationLike { name: string; file: string; line: number; via: string; value?: string; into?: string }

export type BindingVia = "code-default" | string;
export interface BindingValue { value: string; via: BindingVia; at: string; into?: string; documents?: boolean }
export interface Binding {
  name: string;
  reads: Array<{ file: string; line: number; default?: string }>;
  values: BindingValue[];
  /** the distinct values something sets or defaults to (an example file's are left out) */
  distinct: string[];
  disagree: boolean;
}
interface EnvRead { name: string; line: number; default?: string }

export function resolveBindings(files: Record<string, { envReads?: EnvRead[] }>, decls: readonly DeclarationLike[]): Map<string, Binding> {
  const out = new Map<string, Binding>();
  const get = (name: string) => out.get(name) ?? out.set(name, { name, reads: [], values: [], distinct: [], disagree: false }).get(name)!;
  for (const [file, ir] of Object.entries(files)) {
    for (const r of ir.envReads ?? []) {
      const b = get(r.name);
      b.reads.push({ file, line: r.line, ...(r.default !== undefined ? { default: r.default } : {}) });
      if (r.default !== undefined) b.values.push({ value: r.default, via: "code-default", at: `${file}:${r.line}` });
    }
  }
  for (const d of decls) {
    if (d.value === undefined || !out.has(d.name)) continue;
    out.get(d.name)!.values.push({ value: d.value, via: d.via, at: `${d.file}:${d.line}`, ...(d.into ? { into: d.into } : {}), ...(d.via === "env-template" ? { documents: true } : {}) });
  }
  for (const b of out.values()) {
    b.distinct = [...new Set(b.values.filter((v) => !v.documents).map((v) => v.value))];
    b.disagree = b.distinct.length > 1;
  }
  return out;
}

const ENV_NAME = [
  /process\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
  /process\.env\[\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\]/g,
  /import\.meta\.env\.([A-Za-z_][A-Za-z0-9_]*)/g,
  /(?:os\.environ\.get|os\.getenv|environ\.get|getenv)\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/g,
  /(?:os\.)?environ\[\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\]/g,
];

/** The configured names an expression reads (`process.env.CMD ?? "node"` → CMD). */
export function envNamesIn(text: string): string[] {
  const names: string[] = [];
  for (const re of ENV_NAME) for (const m of text.matchAll(re)) if (!names.includes(m[1])) names.push(m[1]);
  return names;
}

/** One line for a binding: its values and where each comes from. */
export function describeBinding(b: Binding): string {
  const vals = b.values.map((v) => `\`${v.value}\` (${v.via === "code-default" ? "the code's default" : v.documents ? "an example file, documents" : v.into ? `written into ${v.into}` : v.via}, ${v.at})`);
  const head = `${b.name}: ${vals.join("; ") || "no value the code or a committed file states"}`;
  return b.disagree
    ? `${head}. THEY DISAGREE: which one a running process gets depends on what its deploy sets (a .env is read only from the process's working directory)`
    : head;
}

// WHAT A COMMAND STARTS (2026-11-04, a field review: a second pm2 ecosystem
// file, started by the deploy's `pm2 start ecosystem.<name>.config.js`, was
// read by nothing: its name was not pm2's default, and "a command runs it" was
// not evidence, though that is the only way a process definition is ever
// referenced).
//
// One definition of a pm2 ecosystem file for every reader (source admission,
// the deployment manifests, the environment declarations), and one reading of
// the commands that start a local file: process managers and runtimes, in
// workflows, shell scripts, package scripts and run configs. A path is
// resolved from the file's folder, then the root, then by its tail when
// exactly one project file ends with it (a deploy `cd`s into the package on
// the host first, the shared-tail rule the command crossings use). Pure:
// texts in, starts out.

import * as path from "path";

/** pm2's ecosystem file by its name: the default `ecosystem.config.js` and
 *  any `ecosystem.<name>.config.js` (pm2 takes any path, and a project keeps
 *  several when one app per file is safer). */
export const PM2_ECOSYSTEM = /^ecosystem(\.[\w-]+)*\.config\.(c?js|mjs|json)$/;
export const isPm2EcosystemName = (base: string): boolean => PM2_ECOSYSTEM.test(base);

/** The commands that start a file. The path is the first argument after any
 *  bare flags; `pm2 start x --only app` keeps its options after the path. */
const STARTER = /(?:^|[\s;&|(`'"=])(pm2(?:-runtime)?\s+(?:start|startOrReload|startOrRestart|startOrGracefulReload|reload|restart)|pm2-runtime|node|nodemon|forever\s+start|tsx|ts-node)((?:\s+--?[\w-]+)*)\s+(["']?)((?:\.{0,2}\/)?[\w@.-]+(?:\/[\w@.-]+)*\.(?:m?js|cjs|json|m?ts|cts))\3(?=$|[\s;&|)`'"])/gm;

export interface Start { target: string; by: string; line: number; command: string; tool: string }

/** The file a path token names: from the folder, from the root, or by a tail exactly one file has. */
export function resolveStarted(token: string, fromDir: string, pool: ReadonlySet<string>): string | null {
  const t = token.replace(/^\.\//, "");
  for (const base of [fromDir, ""]) {
    const rel = path.posix.normalize(path.posix.join(base, t));
    if (pool.has(rel)) return rel;
  }
  if (t.startsWith("../")) return null;
  const tail = t.replace(/^\/+/, "");
  const hits = [...pool].filter((p) => p === tail || p.endsWith(`/${tail}`));
  return hits.length === 1 ? hits[0] : null;
}

/** Every start a set of texts makes, resolved against `pool`. */
export function startsIn(texts: ReadonlyArray<{ rel: string; text: string; fromDir?: string }>, pool: ReadonlySet<string>): Start[] {
  const out: Start[] = [];
  for (const { rel, text, fromDir } of texts) {
    const dir = fromDir ?? (path.posix.dirname(rel) === "." ? "" : path.posix.dirname(rel));
    for (const m of text.matchAll(STARTER)) {
      const target = resolveStarted(m[4], dir, pool);
      if (!target) continue;
      // the match may begin with the newline before the command
      const line = text.slice(0, m.index ?? 0).split("\n").length + (m[0].startsWith("\n") ? 1 : 0);
      out.push({ target, by: rel, line, command: `${m[1].replace(/\s+/g, " ")} ${m[4]}`, tool: m[1].split(/\s+/)[0] });
    }
  }
  return out;
}

/** A started file that is a pm2 process file rather than a script: pm2 was
 *  handed it and it declares `apps`. */
export const isPm2ProcessFile = (s: Start, text: string): boolean =>
  (s.tool === "pm2" || s.tool === "pm2-runtime") && /(^|[{,\s])["']?apps["']?\s*:/m.test(text);

/** Which texts carry commands: shell scripts, workflows, package.json, Procfiles, Dockerfiles. */
export const commandBearing = (rel: string): boolean =>
  /\.(sh|bash)$/.test(rel) || /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/.test(rel) || /(^|\/)(package\.json|Procfile|Dockerfile[\w.-]*)$/.test(rel);

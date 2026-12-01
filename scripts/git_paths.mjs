// Git's paths, as the project's (2026-10-23, from a field review: in a
// monorepo `affected --uncommitted` read every changed file as "not parsed").
// `git status --porcelain` and `git show --name-status` print paths from the
// REPOSITORY root whatever directory they run in, while VibeGraph keys files
// from the PROJECT root, which may be a folder inside the repository. Every
// reader of a git delta goes through here: a path under the project comes
// back relative to it, and one outside it is counted, not passed on.

import { execFileSync } from "node:child_process";

/** The project root's folder inside its repository ("" at the top, "pkg/app/" below). */
export function projectPrefix(cwd) {
  try { return execFileSync("git", ["rev-parse", "--show-prefix"], { cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return ""; }
}

/** A repository-root path as a project path, or null when it is outside the project. */
export function reRoot(file, prefix) {
  if (!prefix) return file;
  return file.startsWith(prefix) ? file.slice(prefix.length) : null;
}

/** Delta entries kept to the project, re-rooted; `outside` counts what was left out. */
export function toProject(entries, prefix) {
  const kept = [];
  let outside = 0;
  for (const e of entries) {
    const file = reRoot(e.file, prefix);
    if (file === null) outside++;
    else kept.push({ ...e, file });
  }
  return { entries: kept, outside };
}

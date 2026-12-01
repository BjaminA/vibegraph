// Merging the project-level entries into the per-language ones (2026-10-30).
// Its own module: the server's CommonJS bundle imports it, and
// discover_project.mjs (top-level await) cannot be bundled there.
/** The project-level entries into the per-language ones: a new id is added,
 *  and one that says what it upgrades (`metadata.upgrades`, a console script
 *  over a public API row) replaces the row of that kind with the same id. */
export function mergeProjectEntries(entries, found) {
  for (const e of found) {
    const i = entries.findIndex((x) => x.id === e.id);
    if (i < 0) entries.push(e);
    else if (e.metadata?.upgrades && entries[i].kind === e.metadata.upgrades) entries[i] = e;
  }
  return entries;
}

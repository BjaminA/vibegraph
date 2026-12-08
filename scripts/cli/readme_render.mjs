// vg-readme Phase 1: readme_facts.mjs's facts as the units of a block. A unit
// is the smallest thing the cap may refuse (one rule, one section), listed in
// the order the cap fills them: what a session needs most comes first.
// Wording is fixed text, so the same facts give the same bytes.

const oneLine = (s) => String(s).replace(/\s*\n\s*/g, " ").trim();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "`a` at x:1, x:9; `b` at y:2" */
function placesText(places) {
  const byName = new Map();
  for (const p of places) {
    if (!byName.has(p.name)) byName.set(p.name, []);
    byName.get(p.name).push(`${p.file}:${p.line}`);
  }
  return [...byName].map(([n, at]) => `\`${n}\` at ${at.join(", ")}`).join("; ");
}

/** The top-level file's units. `nestedFile(dir)` names a group's own file, or null when none is kept. */
export function topUnits(facts, { fileName, nestedFile, command = "vibegraph" }) {
  const units = [];
  const source = facts.rules.length || facts.pendingRules
    ? "from the code and the stated rules (`.vibegraph/constraints.json`)"
    : "from the code alone: no rules are stated in `.vibegraph/constraints.json`";
  units.push({ id: "header", text: [
    "## Derived from the code by VibeGraph",
    "",
    `Written by \`${command} readme sync\` ${source}. Do not edit between the markers: sync rewrites this block and refuses to overwrite a hand edit. \`${command} readme sync --check\` says whether it is current.`,
  ].join("\n") });
  if (facts.objective) units.push({ id: "objective", text: `\n### Objective\n\n${oneLine(facts.objective)}` });

  facts.rules.forEach((r, i) => {
    const lines = [`- **${r.id}** (${r.scope}): ${oneLine(r.text)}`];
    if (r.places.length) lines.push(`  - Where its words name code: ${placesText(r.places)}`);
    if (r.unresolved.length) lines.push(`  - Calls to those names not resolved statically: ${r.unresolved.join(", ")}`);
    const head = i === 0
      ? `\n### Stated rules (${facts.rules.length})\n\nA place under a rule is where the rule's words name code. It does not claim the rule governs that line.\n\n`
      : "";
    units.push({ id: r.id, text: head + lines.join("\n") });
  });
  if (facts.pendingRules) {
    units.push({ id: "pending", text: `${facts.rules.length ? "" : "\n### Stated rules (0)\n\n"}- ${plural(facts.pendingRules, "agent-stated rule")} ${facts.pendingRules === 1 ? "waits" : "wait"} for a person's review and ${facts.pendingRules === 1 ? "is" : "are"} not listed (\`${command} constraints list\`).` });
  }

  const groupLines = facts.archFailed
    ? ["- The architecture model failed on this tree, so no groups or boundaries are listed."]
    : [
      ...facts.clusters.map((c) => {
        const own = c.dir ? nestedFile(c.dir) : null;
        const at = c.dir ? `, code under \`${c.dir}/\`${own ? ` (details in \`${own}\`)` : ""}` : ", no folder of its own";
        return `- ${c.label}: ${plural(c.entries, "entry point")}${at}`;
      }),
      ...facts.groups.map((g) => `- stated group ${g}`),
    ];
  if (facts.unplaced.entries) groupLines.push(`- ${plural(facts.unplaced.entries, "entry point")} ${facts.unplaced.entries === 1 ? "is" : "are"} in no group with a folder of its own and ${facts.unplaced.entries === 1 ? "is" : "are"} not listed in any file (\`${command} brief <entry point>\` gives one).`);
  if (groupLines.length) units.push({ id: "groups", text: `\n### Architecture groups\n\n${groupLines.join("\n")}` });
  if (facts.boundaries.length) units.push({ id: "boundaries", text: `\n### Boundaries (from -> to: protocol · payload keys)\n\n${facts.boundaries.map((b) => `- ${b}`).join("\n")}` });
  if (facts.writers.length) units.push({ id: "single-writers", text: `\n### Data written from one file only\n\n${facts.writers.map((w) => `- ${w}`).join("\n")}` });
  return units;
}

/** A nested file's units, for one folder. */
export function nestedUnits(n, { fileName, command = "vibegraph" }) {
  const units = [{ id: "header", text: [
    `## \`${n.dir}/\`: derived from the code by VibeGraph`,
    "",
    `Written by \`${command} readme sync\` for the code under \`${n.dir}/\`. The stated rules are in the top-level \`${fileName}\`. Do not edit between the markers.`,
  ].join("\n") }];
  for (const s of n.sections) {
    const key = s.label;
    units.push({ id: `${key}: entry points`, text: `\n### ${s.label}\n\nEntry points (${s.entries.length}):\n\n${s.entries.map((e) => `- ${e}`).join("\n") || "- none"}` });
    if (s.boundaries.length) units.push({ id: `${key}: boundaries`, text: `\nLeaves the group through:\n\n${s.boundaries.map((b) => `- ${b}`).join("\n")}` });
    if (s.uncertainty.length) units.push({ id: `${key}: not resolved`, text: `\nCalls not resolved statically on its threads, by the file they are written in:\n\n${s.uncertainty.map((u) => `- ${u}`).join("\n")}` });
  }
  if (n.rules.length) units.push({ id: "rules here", text: `\n### Stated rules with places in this folder\n\n${n.rules.map((r) => `- ${r}`).join("\n")}` });
  return units;
}

/** The line(s) that name what the cap refused. */
export function refusalNote(cap) {
  return (refused) => `\n### Not included\n\n- Past this file's cap of ${String(cap).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} bytes (Codex reads no further): ${refused.map((u) => u.id).join(", ")}.`;
}

/** The empty body a nested file keeps when no group sits in its folder now. */
export const NO_GROUP_BODY = "No architecture group sits in this folder now. `readme sync` keeps the markers because this file holds other text.";

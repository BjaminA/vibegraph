// What each grouping method CLAIMS, and how its groups are read on each axis.
//
// A method is { id, title, claims, groups(analysis), place(analysis, axis) }.
// `claims` maps an axis to the reason the code gives for it: a method is
// scored only there. `place` returns { "entry-point": Map, module: Map } of
// unit id -> group ids. On an axis with no claim the report says "not claimed"
// and `place(analysis, axis)` is read only for the diagnostic section.
//
// To add a method (1B): append one object to METHODS. Nothing else changes.

const push = (map, key, value) => {
  const have = map.get(key) ?? map.set(key, []).get(key);
  if (!have.includes(value)) have.push(value);
};

/** Placements from "entry point -> groups": a module takes the groups of every
 *  thread that reaches it, so shared code can sit in several, and code no
 *  thread reaches sits in none. */
function placementsFrom(analysis, groupsOfCluster) {
  const entry = new Map(), module = new Map();
  for (const c of analysis.clusters) {
    const groups = groupsOfCluster(c);
    for (const ep of c.entryPoints) {
      for (const g of groups) {
        push(entry, ep, g);
        for (const f of analysis.filesOf(ep)) push(module, f, g);
      }
    }
  }
  return { "entry-point": entry, module };
}

const rootKey = (c) => `package:${c.root || "."}`;

export const CLUSTERS = {
  id: "clusters",
  title: "Family and package clusters",
  source: "buildArchModel, src/server/arch_model.ts",
  claims: {
    runtime: "system_map.ts calls a cluster \"a process\", and arch_model.ts gives a listening or spawned file its own box",
    deployment: "arch_model.ts: a package root is \"a directory someone deploys\"; read from the cluster's root, since two clusters can share one",
  },
  groups: (a) => a.clusters.map((c) => ({ id: c.id, label: c.label, members: [...c.entryPoints].sort() })),
  place: (a, axis) => placementsFrom(a, (c) => [axis === "deployment" ? rootKey(c) : c.id]),
};

export const FACTS = {
  id: "fact-groups",
  title: "Groups re-formed from facts",
  source: "regroupFromFacts, src/server/arch_regroup.ts",
  claims: {
    trust: "arch_regroup.ts: processes the code runs as one identity form a group; only those groups (kind \"account\") say who runs",
    deployment: "arch_regroup.ts: the rest are grouped by package root; only those groups (kind \"process\") say what ships together",
  },
  groups: (a) => a.factGroups.map((g) => ({ id: g.id, kind: g.kind, label: g.label, members: [...g.clusters].sort() })),
  place: (a, axis) => {
    // a group formed on identity says nothing of packages, and the package
    // fallback says itself that the code shows no identity for its members
    const kind = { trust: "account", deployment: "process" }[axis];
    return placementsFrom(a, (c) => a.factGroups.filter((g) => (!kind || g.kind === kind) && g.clusters.includes(c.id)).map((g) => g.id));
  },
};

export const METHODS = [CLUSTERS, FACTS];

// ── controls: two groupings nobody would ship ────────────────────────────

const allAxes = (why) => ({ logical: why, runtime: why, deployment: why, trust: why });
const unitsOf = (a) => ({ "entry-point": a.eligible.entryPoints, module: a.eligible.modules.map((m) => m.id) });
const placeEach = (a, groupOf) => Object.fromEntries(Object.entries(unitsOf(a)).map(([kind, ids]) => [kind, new Map(ids.map((u) => [u, [groupOf(u)]]))]));

export const OVER_MERGED = {
  id: "over-merged", title: "Control: every unit in one group", claims: allAxes("control"),
  place: (a) => placeEach(a, () => "everything"),
};
export const OVER_SPLIT = {
  id: "over-split", title: "Control: every unit alone", claims: allAxes("control"),
  place: (a) => placeEach(a, (u) => `only:${u}`),
};
export const CONTROLS = [OVER_MERGED, OVER_SPLIT];

// Shared by export --task and work analyse. The caller chooses whether to
// write contract pages. No packet grants a worker permission to edit files.
import { planWork } from "../src/server/plan_work.ts";
import { computeAcceptance } from "../src/server/quality/acceptance.ts";
import { calibratedVerbs, liveGatingVerbs } from "../src/server/quality/standings.ts";
import { projectFilesOf } from "../src/server/plan_empty.ts";
import { threadSkillKey } from "../src/server/thread_skill_store.ts";
import { routeConstraints } from "../src/server/constraint_store.ts";

export function taskPlan({ task, maxPackets, threads, env, absRoot, constraints, stack, profile, model, commit }) {
  const byEp = new Map(threads.map((t) => [t.entryPointId, t]));
  const raw = planWork({
    task, maxPackets, threads: env.threads, entryPoints: env.entryPoints,
    skillFor: (id) => byEp.get(id)?.skill ?? { exists: false, key: threadSkillKey(id), entryPointId: id },
    contractFor: (id) => { const t = byEp.get(id); return t ? { ...t.summary, constraints: t.routed.length } : null; },
    emptyFacts: { files: env.files, projectFiles: () => projectFilesOf(absRoot), rules: constraints },
  });
  const calibrated = new Set([...calibratedVerbs(), ...liveGatingVerbs()]);
  const packets = raw.packets.map((p) => {
    const t = byEp.get(p.entryPointId);
    const routed = routeConstraints(constraints, { entryPointId: p.entryPointId, filesReached: p.filesReached, stack: stack.byThread[p.entryPointId] ?? [] });
    const acceptance = computeAcceptance({
      packetId: `p${p.order}`, entryPointId: p.entryPointId,
      scope: { files: p.filesReached, declaredBy: "thread" },
      routedConstraints: routed, profile, model, calibrated,
      task: {
        constraintsRouted: routed.length > 0,
        effectfulBoundaries: Object.values(t?.summary.effects ?? {}).some((n) => n > 0),
        systemPacket: false, crossLanguage: (t?.summary.crossesInto.length ?? 0) > 0, retry: false,
      },
      commit,
    });
    return { id: `p${p.order}`, ...p, routedConstraints: routed.map((c) => c.id), contractFile: t?.file ?? null, acceptance };
  });
  return { ...raw, packets, note: "Deterministic: plan_work over the remit index + computeAcceptance per packet. The brief a live run writes (packet tasks, edit scopes, system packets) is a model's work and is NOT here." };
}

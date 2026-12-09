// The edge grammar on a PLANNED line (PLAN-M-EXPLAIN E5). A boundary the plan
// names and the code does not have yet is drawn dashed (status planned). Its
// ends and line form come from the protocol the plan wrote for it, when it
// wrote one. Each planned rule about it is a planned check. Every value is
// PLANNED, with the plan item it came from as its evidence: what the plan
// says, never what the code does.

import type { EdgeChannels, Check, Interaction, Protection } from "../../shared/edge_grammar.ts";

/** A planned rule's words → the check it plans (a word match, said as one). */
const CHECK_WORDS: Array<[RegExp, Check]> = [
  [/\b(sign(ature|ed)|verif(y|ies|ied)|credential issued)\b/i, "credential"],
  [/\b(auth\w*|token|sign[- ]?in|log[- ]?in|api key|bearer)\b/i, "auth"],
  [/\b(schema|validat\w*|well[- ]formed)\b/i, "schema"],
  [/\b(allow[- ]?list\w*|whitelist\w*)\b/i, "allowlist"],
  [/\bhandshake\b/i, "handshake"],
];

export function plannedChannels(
  b: { id: string; from: string; protocol?: string; status?: string },
  opener: string,
  rules: readonly string[],
  verdict?: string,
): EdgeChannels {
  const proto = b.protocol ?? "";
  let interaction: Interaction = "call";
  if (/stream|tunnel|websocket|\bwss?\b|grpc|sse/i.test(proto)) interaction = "stream";
  else if (/command|exec|run|shell|ssh/i.test(proto)) interaction = "command";
  else if (/queue|publish|event|message|notify|webhook/i.test(proto)) interaction = "message";
  let protection: Protection | null = null;
  if (/\bm(utual[- ])?tls\b/i.test(proto)) protection = "mtls";
  else if (/\b(https|wss|tls)\b/i.test(proto)) protection = "tls";
  else if (/\bhttp\b|\bws\b/i.test(proto) && !/https|wss/i.test(proto)) protection = "none";
  const checks = rules.map((r) => {
    const hit = CHECK_WORDS.find(([re]) => re.test(r));
    return { value: hit?.[1] ?? "policy", kind: "PLANNED" as const, evidence: `${r}${hit ? " (the check read from the rule's words)" : ""}` };
  });
  // one badge per check kind: two rules both saying "authenticate" are one shield
  const seen = new Set<string>();
  const uniq = checks.filter((c) => (seen.has(c.value) ? false : (seen.add(c.value), true)));
  return {
    status: { value: "planned", kind: "PLANNED", evidence: `planned boundary ${b.id}${b.status ? ` (${b.status})` : ""}${verdict ? `; plan check: ${verdict}` : ""}` },
    ...(protection ? { protection: { value: protection, kind: "PLANNED", evidence: `the plan's protocol for ${b.id}: ${proto}` } } : {}),
    interaction: {
      value: interaction, kind: "PLANNED", opener,
      evidence: proto ? `the plan's protocol for ${b.id}: ${proto}` : `the plan names no protocol for ${b.id}: drawn as a call`,
    },
    checks: uniq,
  };
}

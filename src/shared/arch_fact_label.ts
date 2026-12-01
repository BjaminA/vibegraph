// GROUP LABELS FROM FACTS (2026-10-06, direction review M12). A ratified
// group label is a sentence someone wrote once ("the admin host, 3 of 17
// identities, port 4000") and it went stale as the code moved. A group formed
// from facts carries `labelFrom: "facts"`, and its label is REBUILT from its
// members every time the map is derived: what every member shares — the
// identity the code runs it as, the port it listens on — and nothing a member
// does not use. Webview-safe.
//
// 2026-10-23 (field review: a whole web app with several identities was
// labelled "runs as $SOME_CONFIG_PATH", the first identity found). A label
// leads with what its members DO, from their family; "runs as" is said only
// when every member shows the same ONE identity, and several are counted.

import type { ArchNodeRecord } from "./protocol.ts";

const fileOf = (evidence: string) => evidence.split(":")[0];

/** Every distinct identity a box runs as, as the code shows it (arch_identity.ts).
 *  A variable GIVEN by the file that CREATED the identity is how that identity
 *  is handed over (`createRunAccount()` then `spawn(…, { env: { RUN_CONFIG_PATH } })`),
 *  not a second one. */
export function identitiesOf(n: ArchNodeRecord): string[] {
  const all = n.identity ?? [];
  const creators = new Set(all.filter((i) => i.kind === "created").map((i) => fileOf(i.evidence)));
  return [...new Set(all.filter((i) => !(i.kind === "given" && creators.has(fileOf(i.evidence))))
    .map((i) => (i.kind === "created" ? "its own identity per run" : i.name)))];
}

/** The ONE identity a box runs as, or null: when the code shows none, and
 *  when it shows several (the first one found is not who it runs as). */
export function identityOf(n: ArchNodeRecord): string | null {
  const ids = identitiesOf(n);
  return ids.length === 1 ? ids[0] : null;
}

/** The package root a cluster belongs to, from its id (`cluster:<family>:<root>[:<base>]`). */
export function rootOf(n: ArchNodeRecord): string {
  return n.id.split(":")[2] ?? ".";
}

const FAMILY_DOES: Record<string, string> = {
  web: "web app", mcp: "MCP server", api: "HTTP API", model: "model", library: "library", scripts: "scripts", cli: "command line",
};

/** What a box does, from its family (`api-express` → HTTP API); a script or
 *  command that listens is a server. */
export function doesOf(n: ArchNodeRecord): string {
  const f = (n.family ?? "").split("-")[0];
  if ((f === "scripts" || f === "cli") && n.runtime?.how?.includes("listens")) return "server";
  return FAMILY_DOES[f] ?? (n.runtime ? "process" : "code");
}

const shared = <T,>(xs: Array<T | null | undefined>): T | null => (xs.length && xs.every((x) => x != null && x === xs[0]) ? (xs[0] as T) : null);

export function factLabel(members: ArchNodeRecord[]): string {
  if (!members.length) return "no members";
  const does = [...new Set(members.map(doesOf))];
  const who = shared(members.map(identityOf));
  const ids = new Set(members.flatMap(identitiesOf));
  const port = shared(members.map((m) => m.runtime?.port ?? null));
  const root = shared(members.map(rootOf));
  const parts = [
    does.length <= 2 ? does.join(" + ") : `${does.slice(0, 2).join(" + ")} + ${does.length - 2} more`,
    ...(who ? [`runs as ${who}`] : ids.size > 1 ? [`${ids.size} identities`] : []),
    ...(port ? [`port ${port}`] : []),
    ...(!who && root && root !== "." ? [`package ${root}`] : []),
  ];
  return parts.join(" · ").slice(0, 80);
}

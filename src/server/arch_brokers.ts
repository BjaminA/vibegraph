// M-BROKER (2026-11-02, a field review: "the platform is a string on an edge,
// not a node"). A platform client that carries a named command hands it to an
// out-of-process service, which decides whether to run it and runs it. On the
// map that service was only a label on each caller → target edge, so it could
// not be clicked, its transports could not be told apart (a web client and a
// gRPC client reach the same service) and there was nowhere to say what may
// be invoked through it. Here a hop carried by a `platform` client passes
// THROUGH `broker:<scope>`: caller → broker with the client's wire, broker →
// target with the names the caller hands it.
//
// Derived by ROLE, never by a name table: any client whose role is `platform`
// (the stack's tables, or a person's stated role) is a carrier. Its checks on
// the way (identity, an allow-list) are not in the code: a stated rule says
// what may pass (`broker-allows`), and a ratified software spec of the
// platform says how it decides.

import { brokerFamily, carrierWire, isBrokerCarrier, type CommandCarrier, type ProtocolAnswer } from "../shared/arch_protocol.ts";
import type { ArchNodeRecord, ArchRef } from "../shared/protocol.ts";
import type { HelperReading } from "./broker_helpers.ts";

/** 2026-11-03 (M-BINDINGS): what the broker's other clients are read from */
export interface BrokerExtra {
  /** the stack's tools and each file's import bindings (stack.ts) */
  stack?: { tools?: ReadonlyArray<{ tool: string; role: string; origin?: string }>; importsByFile?: Readonly<Record<string, ReadonlyArray<{ spec: string }>>> } | null;
  /** where a file runs (runs_in.ts), when known */
  whereRuns?: (file: string) => "browser" | "server" | "both" | undefined;
}
type Where = "browser" | "server" | "both";

export interface BrokerLeg { from: string; to: string; proto: ProtocolAnswer; side: "caller" | "callee" }

/** The name a command hop hands the service, only where the code shows it:
 *
 *   - the name the dispatcher is installed as, when its own `$0` case
 *     declares it (`invokedAs`): the hop's literal names that command
 *   - the call's first argument, a string literal or an array literal's first
 *     element: `client.command("bash", ["orders/x.sh"])` hands it `bash` (the
 *     script is bash's argument); the hop's own literal there is the command,
 *     by its last segment
 *   - anything else is null, never a guess. Measured on a real project
 *     (2026-11-02): reading the hop's literal as the command named 35 SCRIPTS
 *     that the code hands the service as arguments to its one dispatcher, and
 *     a rule allowing the dispatcher's names read 43 false violations. */
export function commandName(path: string, firstArg?: string | null, invokedAs?: string | null): string | null {
  if (invokedAs) return invokedAs;
  const lit = firstArg ? /^\s*\[?\s*(["'`])([^"'`$]*)\1/.exec(firstArg)?.[2] : undefined;
  if (!lit) return null;
  return lit === path || path.endsWith(lit) || lit.endsWith(path) ? (path.split(/[\\/]/).pop() || path) : lit;
}

type IrLike = { args?: string[]; callTarget?: string; funcName?: string; name?: string; params?: string[] } | null;
const LITERAL = /^\s*(["'`])[^"'`$]*\1\s*$/;

/** The first argument of the call that HANDS the service the command, where
 *  the code shows it. Only the client's own call does: the hop's call when it
 *  is one (`client.command("bash", …)`); a project helper's call when the
 *  helper passes its first parameter on as the command (`run(command, args)`
 *  → `client.command(command, args)`); the literal a helper always hands.
 *  A helper that wraps its argument into a command of its own (a script path
 *  handed to one dispatcher) shows no name: null. `carrierSites`: the thread's
 *  calls attributed to the carrier. */
export function handedArg(
  hop: { file: string; nodeId: string; line?: number },
  carrierSites: ReadonlyArray<{ file: string; nodeId: string }>,
  nodeAt: (file: string, id: string, line?: number) => IrLike,
): string | null {
  const at = nodeAt(hop.file, hop.nodeId, hop.line);
  if (!at) return null;
  if (carrierSites.some((s) => s.file === hop.file && s.nodeId === hop.nodeId)) return at.args?.[0] ?? null;
  const callee = (at.callTarget ?? at.funcName ?? "").split(".").pop();
  for (const s of carrierSites) {
    const cut = s.nodeId.lastIndexOf(".fn/");
    const fn = cut < 0 ? null : nodeAt(s.file, s.nodeId.slice(0, cut + 3));
    const call = nodeAt(s.file, s.nodeId);
    if (!fn || !call || !callee || fn.name !== callee) continue;
    const first = (call.args?.[0] ?? "").trim();
    const param = (fn.params?.[0] ?? "").replace(/[:=?].*$/, "").trim();
    if (param && first === param) return at.args?.[0] ?? null;
    if (LITERAL.test(first)) return first;
  }
  return null;
}

/** At most this many sites per broker are kept for its rule (`broker-allows`). */
const MAX_SITES = 200;

export function brokerSet(maxRefs: number) {
  const byId = new Map<string, { family: string; carriers: Map<string, string>; carrierSites: Map<string, Set<string>>; froms: Set<string>; callers: Set<string>; commands: Set<string>; sites: Map<string, { command: string | null; file: string; line: number; helper?: string }>; helpers: Map<string, { reading: HelperReading; sites: number }>; threads: Set<string>; refs: ArchRef[] }>();
  return {
    /** The two legs a hop takes through the service its carrier reaches. */
    legs(carrier: CommandCarrier, from: string, to: string, hop: { file: string; nodeId: string; path: string; callee: string; line?: number; invokedAs?: string | null }, ep: string, firstArg?: string | null, readHelper?: () => HelperReading | null): BrokerLeg[] {
      const family = brokerFamily(carrier.tool);
      const id = `broker:${family}`;
      const b = byId.get(id) ?? byId.set(id, { family, carriers: new Map(), carrierSites: new Map(), froms: new Set(), callers: new Set(), commands: new Set(), sites: new Map(), helpers: new Map(), threads: new Set(), refs: [] }).get(id)!;
      const wire = carrierWire(carrier);
      b.carriers.set(carrier.tool, wire.protocol);
      b.froms.add(from);
      b.callers.add(hop.file);
      const name = commandName(hop.path, firstArg, hop.invokedAs);
      if (name) b.commands.add(name);
      const site = `${hop.file}:${hop.line ?? 0}`;
      (b.carrierSites.get(carrier.tool) ?? b.carrierSites.set(carrier.tool, new Set()).get(carrier.tool)!).add(site);
      if (!b.sites.has(site) && b.sites.size < MAX_SITES) {
        // M-BROKER.5: a name not shown at the call is read from the helper that builds it
        const reading = name === null ? readHelper?.() ?? null : null;
        if (reading) {
          const h = b.helpers.get(reading.helper) ?? b.helpers.set(reading.helper, { reading, sites: 0 }).get(reading.helper)!;
          h.sites++;
        }
        b.sites.set(site, { command: name, file: hop.file, line: hop.line ?? 0, ...(reading ? { helper: reading.helper } : {}) });
      }
      b.threads.add(ep);
      if (b.refs.length < maxRefs) b.refs.push({ file: hop.file, nodeId: hop.nodeId, text: `${hop.callee} ${hop.path}`.slice(0, 160) });
      return [
        { from, to: id, proto: wire, side: "caller" },
        { from: id, to, proto: { protocol: "command", basis: `${family} receives the named command from the caller and starts it; what it checks on the way is not in this code` }, side: "callee" },
      ];
    },
    nodes(extra: BrokerExtra = {}): ArchNodeRecord[] {
      const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
      const unread = (b: { sites: Map<string, { command: string | null; helper?: string }> }) => [...b.sites.values()].filter((s) => s.command === null && !s.helper).length;
      // 2026-11-03 (M-BINDINGS, a field review: "one broker, one wire" while the
      // platform's gRPC client sat beside it as a separate tool): every client of
      // the platform's scope the project imports is a carrier, those that hand no
      // command too, each with where the files importing it run
      const importers = (tool: string) => Object.entries(extra.stack?.importsByFile ?? {})
        .filter(([, bs]) => bs.some((b) => b.spec === tool || b.spec.startsWith(`${tool}/`))).map(([f]) => f);
      const placement = (tool: string) => {
        const files = importers(tool);
        const placed: Partial<Record<Where | "unplaced", number>> = {};
        for (const f of files) { const w = extra.whereRuns?.(f) ?? "unplaced"; placed[w] = (placed[w] ?? 0) + 1; }
        const known = (["browser", "server", "both"] as const).filter((w) => placed[w]);
        const runsIn: Where | undefined = !known.length ? undefined : known.length === 1 ? known[0] : "both";
        return { files: files.length, ...(runsIn ? { runsIn } : {}), ...(files.length ? { placed } : {}) };
      };
      return [...byId.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([id, b]) => {
        const siblings = (extra.stack?.tools ?? []).filter((t) => t.origin !== "project" && brokerFamily(t.tool) === b.family && !b.carriers.has(t.tool)
          && isBrokerCarrier({ tool: t.tool, role: t.role, how: "present" }));
        const carriers = [
          ...[...b.carriers].map(([tool, wire]) => ({ tool, wire })),
          ...siblings.map((t) => ({ tool: t.tool, wire: carrierWire({ tool: t.tool, role: t.role, how: "present" }).protocol })),
        ].sort((x, y) => x.tool.localeCompare(y.tool)).map((c) => ({ ...c, commands: b.carrierSites.get(c.tool)?.size ?? 0, ...placement(c.tool) }));
        const sites = b.sites.size, read = sites - unread(b);
        return {
        id, kind: "broker" as const, label: b.family,
        // the confidence beside the count: how many of its sites the names were read at
        sublabel: `command broker · ${plural(b.froms.size, "caller")} · ${plural(b.commands.size, "command")}${sites ? ` at ${read} of ${plural(sites, "site")}` : ""}`
          + `${b.helpers.size ? ` · ${plural(b.helpers.size, "helper")}` : ""}${carriers.length > 1 ? ` · ${carriers.length} clients` : ""}`,
        category: "platform" as const, source: "derived" as const,
        threads: [...b.threads].sort(), refs: b.refs,
        callers: [...b.callers].sort(),
        carriers,
        commands: [...b.commands].sort(),
        commandSites: [...b.sites.values()].sort((x, y) => x.file.localeCompare(y.file) || x.line - y.line),
        ...(b.helpers.size ? { commandHelpers: [...b.helpers.values()].sort((x, y) => y.sites - x.sites || x.reading.helper.localeCompare(y.reading.helper)).map((h) => ({ ...h.reading, sites: h.sites })) } : {}),
        };
      });
    },
  };
}

/** A carrier in words: its wire, where its importers run, the commands it carried. */
export function carrierLine(c: { tool: string; wire: string; commands?: number; files?: number; runsIn?: string; placed?: Partial<Record<string, number>> }): string {
  const where = c.placed && Object.keys(c.placed).length
    ? `, imported in ${Object.entries(c.placed).map(([w, n]) => `${n} ${w === "unplaced" ? "file(s) nothing places" : `${w} file(s)`}`).join(", ")}`
    : "";
  const cmds = c.commands === undefined ? "" : c.commands ? `, ${c.commands} command site(s)` : ", no command seen through it";
  return `${c.tool} over ${c.wire}${where}${cmds}`;
}

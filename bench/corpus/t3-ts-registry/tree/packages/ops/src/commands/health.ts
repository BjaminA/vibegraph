import { EXIT, type CommandContext } from "../../../core/src/index.ts";
import type { OpsServices, ProbeResult } from "../services.ts";

interface Row extends ProbeResult {
  readonly target: string;
}

/** health: probes every configured target at once; exits 69 when any is down. */
export async function health(ctx: CommandContext<OpsServices>): Promise<number> {
  const { probe, targets } = ctx.services;
  if (targets.length === 0) {
    ctx.logger.warn("no health targets configured");
    return EXIT.ok;
  }
  const rows: Row[] = await Promise.all(
    targets.map(async (target) => {
      try {
        return { target, ...(await probe.check(target)) };
      } catch (err) {
        return { target, ok: false, latencyMs: 0, detail: err instanceof Error ? err.message : String(err) };
      }
    }),
  );
  for (const r of rows) {
    ctx.out.line(`${r.ok ? "up" : "down"}\t${r.target}\t${r.latencyMs}ms${r.detail ? `\t${r.detail}` : ""}`);
  }
  const down = rows.filter((r) => !r.ok).map((r) => r.target);
  if (down.length > 0) {
    ctx.logger.error("targets down", { down });
    return EXIT.unavailable;
  }
  return EXIT.ok;
}

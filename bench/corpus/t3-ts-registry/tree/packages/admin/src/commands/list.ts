import { DAY_MS, EXIT, numberFlag, type CommandContext } from "../../../core/src/index.ts";
import type { AdminServices } from "../sessions/store.ts";

/** list [--user NAME] [--limit N]: the sessions, oldest first, with their age in days. */
export async function list(ctx: CommandContext<AdminServices>): Promise<number> {
  const user = typeof ctx.flags.user === "string" ? ctx.flags.user : undefined;
  const limit = numberFlag(ctx.flags, "limit", Number.POSITIVE_INFINITY);
  const now = ctx.clock.now().getTime();
  const sessions = (await ctx.services.sessions.list()).filter((s) => user === undefined || s.user === user);
  const shown = sessions.slice(0, limit);
  for (const s of shown) {
    const age = Math.floor((now - s.createdAt.getTime()) / DAY_MS);
    ctx.out.line(`${s.id}\t${s.user}\t${s.createdAt.toISOString()}\t${age}d`);
  }
  ctx.logger.debug("listed sessions", { shown: shown.length, total: sessions.length });
  return EXIT.ok;
}

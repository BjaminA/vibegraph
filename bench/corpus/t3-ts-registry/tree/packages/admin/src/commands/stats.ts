import { EXIT, type CommandContext } from "../../../core/src/index.ts";
import type { AdminServices } from "../sessions/store.ts";

/** stats: how many sessions each user holds, most first, then the total. */
export async function stats(ctx: CommandContext<AdminServices>): Promise<number> {
  const counts = new Map<string, number>();
  for (const s of await ctx.services.sessions.list()) {
    counts.set(s.user, (counts.get(s.user) ?? 0) + 1);
  }
  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [user, n] of rows) ctx.out.line(`${user}\t${n}`);
  ctx.out.line(`total\t${rows.reduce((sum, [, n]) => sum + n, 0)}`);
  return EXIT.ok;
}

import { EXIT, UsageError, type CommandContext } from "../../../core/src/index.ts";
import type { AdminServices } from "../sessions/store.ts";

/** revoke ID: deletes one session. */
export async function revoke(ctx: CommandContext<AdminServices>): Promise<number> {
  const id = ctx.args[0];
  if (id === undefined) throw new UsageError("revoke needs a session id");
  const session = await ctx.services.sessions.get(id);
  if (session === undefined) {
    ctx.logger.warn("no such session", { id });
    return EXIT.failure;
  }
  await ctx.services.sessions.remove(id);
  ctx.logger.info("session revoked", { id, user: session.user });
  ctx.out.line(`revoked ${id}`);
  return EXIT.ok;
}

import { EXIT, UsageError, type CommandContext } from "../../../core/src/index.ts";
import type { OpsServices } from "../services.ts";

/** drain WORKER: the worker takes no new jobs and finishes what it has. */
export async function drain(ctx: CommandContext<OpsServices>): Promise<number> {
  const worker = ctx.args[0];
  if (worker === undefined) throw new UsageError("drain needs a worker name");
  const known = await ctx.services.pool.workers();
  if (!known.includes(worker)) {
    ctx.logger.warn("no such worker", { worker, known });
    return EXIT.failure;
  }
  await ctx.services.pool.drain(worker);
  ctx.logger.info("worker drained", { worker });
  ctx.out.line(`draining ${worker}`);
  return EXIT.ok;
}

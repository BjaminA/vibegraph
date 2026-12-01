import { EXIT, type CommandContext } from "../command.ts";
import type { CoreServices } from "../config.ts";

export const VERSION = "1.4.0";

/** version: prints the toolbox release. */
export async function version(ctx: CommandContext<CoreServices>): Promise<number> {
  ctx.out.line(`toolbox ${VERSION}`);
  return EXIT.ok;
}

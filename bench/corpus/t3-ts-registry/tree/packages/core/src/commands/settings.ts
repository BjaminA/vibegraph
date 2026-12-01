import { EXIT, type CommandContext } from "../command.ts";
import type { CoreServices } from "../config.ts";

const SECRET = /_(TOKEN|SECRET|PASSWORD)$/;

/** A setting's value as it may be shown: secrets masked. */
export function shown(name: string, value: string): string {
  return SECRET.test(name) ? "****" : value;
}

/** settings [NAME]: prints the resolved settings, or one of them. */
export async function settings(ctx: CommandContext<CoreServices>): Promise<number> {
  const { config } = ctx.services;
  const wanted = ctx.args[0];
  if (wanted !== undefined) {
    const value = config[wanted];
    if (value === undefined) {
      ctx.logger.warn("setting not set", { name: wanted });
      return EXIT.failure;
    }
    ctx.out.line(`${wanted}=${shown(wanted, value)}`);
    return EXIT.ok;
  }
  for (const name of Object.keys(config).sort()) {
    ctx.out.line(`${name}=${shown(name, config[name])}`);
  }
  return EXIT.ok;
}

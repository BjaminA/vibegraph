import type { CommandMap } from "../command.ts";
import type { CoreServices } from "../config.ts";
import { settings } from "./settings.ts";
import { version } from "./version.ts";

export const COMMANDS: CommandMap<CoreServices> = {
  settings,
  version,
};

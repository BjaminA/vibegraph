// The core tool: `npm run core -- <command> [options]`.

import { systemClock } from "./clock.ts";
import { dispatch, stdoutOutput } from "./command.ts";
import { COMMANDS } from "./commands/index.ts";
import { loadConfig } from "./config.ts";
import { createLogger, isLevel } from "./logger.ts";

const config = loadConfig(process.env);
const logger = createLogger({ name: "core", level: isLevel(config.LOG_LEVEL) ? config.LOG_LEVEL : "info" });

process.exitCode = await dispatch(COMMANDS, process.argv.slice(2), {
  logger,
  clock: systemClock,
  out: stdoutOutput,
  services: { config },
});

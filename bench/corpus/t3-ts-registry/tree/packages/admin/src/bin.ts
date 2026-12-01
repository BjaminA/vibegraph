// The admin tool: `npm run admin -- <command> [options]`.

import { createLogger, dispatch, isLevel, loadConfig, stdoutOutput, systemClock } from "../../core/src/index.ts";
import { COMMANDS } from "./commands/index.ts";
import { InMemorySessionStore } from "./sessions/memory_store.ts";

const config = loadConfig(process.env);
const logger = createLogger({ name: "admin", level: isLevel(config.LOG_LEVEL) ? config.LOG_LEVEL : "info" });

// Local runs use the in-memory store; a deployment wires its own SessionStore here.
const sessions = new InMemorySessionStore();

process.exitCode = await dispatch(COMMANDS, process.argv.slice(2), {
  logger,
  clock: systemClock,
  out: stdoutOutput,
  services: { sessions },
});

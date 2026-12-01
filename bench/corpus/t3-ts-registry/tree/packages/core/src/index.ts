// The shared layer every tool builds on. Test helpers live apart, in testing.ts.

export { numberFlag, parseArgs, UsageError, type Flags, type ParsedArgs } from "./args.ts";
export { DAY_MS, fixedClock, systemClock, type Clock } from "./clock.ts";
export {
  dispatch,
  EXIT,
  stdoutOutput,
  type CommandContext,
  type CommandHandler,
  type CommandMap,
  type Output,
  type Runtime,
} from "./command.ts";
export { loadConfig, type Config, type CoreServices } from "./config.ts";
export { createLogger, isLevel, type Level, type Logger, type LogSink } from "./logger.ts";

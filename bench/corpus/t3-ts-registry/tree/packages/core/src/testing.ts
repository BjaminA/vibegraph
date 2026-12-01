import type { Flags } from "./args.ts";
import { fixedClock } from "./clock.ts";
import type { CommandContext, Output } from "./command.ts";
import type { Level, Logger } from "./logger.ts";

export interface LogRecord {
  level: Level;
  message: string;
  fields?: Record<string, unknown>;
}

export interface Recorded {
  readonly lines: string[];
  readonly logs: LogRecord[];
}

export interface TestOptions {
  args?: string[];
  flags?: Flags;
  now?: Date;
}

/** The time tests run at unless they say otherwise. */
export const TEST_NOW = new Date("2026-03-01T12:00:00Z");

/** A context for calling a handler directly: a fixed clock, and the output and logs kept. */
export function testContext<S>(services: S, opts: TestOptions = {}): { ctx: CommandContext<S>; recorded: Recorded } {
  const recorded: Recorded = { lines: [], logs: [] };
  const log = (level: Level) => (message: string, fields?: Record<string, unknown>) => {
    recorded.logs.push({ level, message, fields });
  };
  const logger: Logger = { debug: log("debug"), info: log("info"), warn: log("warn"), error: log("error") };
  const out: Output = {
    line: (text) => {
      recorded.lines.push(text);
    },
  };
  const ctx: CommandContext<S> = {
    args: opts.args ?? [],
    flags: opts.flags ?? {},
    logger,
    clock: fixedClock(opts.now ?? TEST_NOW),
    out,
    services,
  };
  return { ctx, recorded };
}

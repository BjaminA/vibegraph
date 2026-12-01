import { systemClock, type Clock } from "./clock.ts";

export type Level = "debug" | "info" | "warn" | "error";

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export const isLevel = (x: unknown): x is Level => typeof x === "string" && Object.hasOwn(ORDER, x);

export interface Logger {
  debug(message: string, fields?: Record<string, unknown>): void;
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

export interface LogSink {
  write(line: string): void;
}

const stderrSink: LogSink = {
  write: (line) => {
    process.stderr.write(`${line}\n`);
  },
};

export interface LoggerOptions {
  service: string;
  level?: Level;
  sink?: LogSink;
  clock?: Clock;
}

/** One JSON record per line, to stderr unless a sink is given. */
export function createLogger(opts: LoggerOptions): Logger {
  const min = ORDER[opts.level ?? "info"];
  const sink = opts.sink ?? stderrSink;
  const clock = opts.clock ?? systemClock;
  const write = (level: Level, message: string, fields?: Record<string, unknown>) => {
    if (ORDER[level] < min) return;
    sink.write(JSON.stringify({ time: clock.now().toISOString(), level, service: opts.service, message, ...fields }));
  };
  return {
    debug: (message, fields) => write("debug", message, fields),
    info: (message, fields) => write("info", message, fields),
    warn: (message, fields) => write("warn", message, fields),
    error: (message, fields) => write("error", message, fields),
  };
}

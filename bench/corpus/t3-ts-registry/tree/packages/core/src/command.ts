import { parseArgs, UsageError, type Flags } from "./args.ts";
import type { Clock } from "./clock.ts";
import type { Logger } from "./logger.ts";

/** Where a command prints its result for people: one line per call. */
export interface Output {
  line(text: string): void;
}

export const stdoutOutput: Output = {
  line: (text) => {
    process.stdout.write(`${text}\n`);
  },
};

/** Process exit codes. 64 and 69 are the sysexits values. */
export const EXIT = { ok: 0, failure: 1, usage: 64, unavailable: 69 } as const;

/** What every command is handed. `services` is the tool's own: a session store, a probe. */
export interface CommandContext<S> {
  readonly args: readonly string[];
  readonly flags: Flags;
  readonly logger: Logger;
  readonly clock: Clock;
  readonly out: Output;
  readonly services: S;
}

/** A command: reads its context and resolves to the process exit code. */
export type CommandHandler<S> = (ctx: CommandContext<S>) => Promise<number>;

/** Command name to handler. */
export type CommandMap<S> = Readonly<Record<string, CommandHandler<S>>>;

/** What a tool's entry point builds once per process. */
export type Runtime<S> = Omit<CommandContext<S>, "args" | "flags">;

/**
 * Runs the command `argv` names. A name `commands` does not hold is a usage
 * error, logged with the names that are available.
 */
export async function dispatch<S>(
  commands: CommandMap<S>,
  argv: readonly string[],
  runtime: Runtime<S>,
): Promise<number> {
  const { command, args, flags } = parseArgs(argv);
  const available = Object.keys(commands).sort();
  if (command === undefined) {
    runtime.logger.error("no command given", { available });
    return EXIT.usage;
  }
  const handler = Object.hasOwn(commands, command) ? commands[command] : undefined;
  if (handler === undefined) {
    runtime.logger.error("unknown command", { command, available });
    return EXIT.usage;
  }
  try {
    return await handler({ ...runtime, args, flags });
  } catch (err) {
    if (err instanceof UsageError) {
      runtime.logger.error(err.message, { command });
      return EXIT.usage;
    }
    runtime.logger.error("command failed", { command, error: err instanceof Error ? err.message : String(err) });
    return EXIT.failure;
  }
}

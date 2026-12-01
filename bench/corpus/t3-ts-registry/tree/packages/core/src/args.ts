export type Flags = Readonly<Record<string, string | boolean>>;

export interface ParsedArgs {
  command: string | undefined;
  args: string[];
  flags: Flags;
}

/** A wrong or missing argument. The runner reports it and exits 64. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

/**
 * `<command> [positional…] [--name value | --name=value | --switch] [-- rest…]`.
 * Flag values stay strings; a flag with no value is `true`.
 */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  const [command, ...rest] = argv;
  const args: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--") {
      args.push(...rest.slice(i + 1));
      break;
    }
    if (!arg.startsWith("--")) {
      args.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    if (eq !== -1) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[arg.slice(2)] = next;
      i++;
    } else {
      flags[arg.slice(2)] = true;
    }
  }
  return { command, args, flags };
}

/** A numeric flag: `fallback` when it is absent, a usage error when it is not a number. */
export function numberFlag(flags: Flags, name: string, fallback: number): number {
  const raw = flags[name];
  if (raw === undefined) return fallback;
  const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN;
  if (!Number.isFinite(value)) throw new UsageError(`--${name} needs a number`);
  return value;
}

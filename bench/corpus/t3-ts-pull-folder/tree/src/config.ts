// Settings from the environment. The only module that reads process.env: the
// rest of the code receives its settings as arguments.

export interface Config {
  port: number;
  host: string;
  sessionDays: number;
}

type Env = Record<string, string | undefined>;

function integer(env: Env, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) throw new RangeError(`${name} must be a positive integer, got ${raw}`);
  return value;
}

export function loadConfig(env: Env = process.env): Config {
  return {
    port: integer(env, "PORT", 8080),
    host: env.HOST || "127.0.0.1",
    sessionDays: integer(env, "SESSION_DAYS", 14),
  };
}

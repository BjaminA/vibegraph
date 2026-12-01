/** The tools' settings: every TOOLBOX_* environment variable, prefix removed. */
export type Config = Readonly<Record<string, string>>;

export interface CoreServices {
  readonly config: Config;
}

const PREFIX = "TOOLBOX_";

export function loadConfig(env: Readonly<Record<string, string | undefined>>): Config {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith(PREFIX) && value !== undefined && value !== "") {
      out[key.slice(PREFIX.length)] = value;
    }
  }
  return Object.freeze(out);
}

// Settings, read once at start-up from the environment. Every setting has a
// default, so the service starts with an empty environment (the tests rely on
// it). A value that is present but malformed stops start-up with its name.

import { isLogLevel } from "./log/logger.ts";
import type { LogLevel } from "./log/logger.ts";

export interface Config {
  port: number;
  host: string;
  logLevel: LogLevel;
  catalogueBaseUrl: string;
  stockBaseUrl: string;
  retryAttempts: number;
  retryBackoffMs: number;
  cacheTtlSeconds: number;
  defaultPageSize: number;
  maxPageSize: number;
  userAgent: string;
  showOutOfStock: boolean;
}

export type Env = Record<string, string | undefined>;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const TRUE = ["1", "true", "yes", "on"];
const FALSE = ["0", "false", "no", "off"];

function present(env: Env, name: string): string | undefined {
  const raw = env[name];
  return raw === undefined || raw.trim() === "" ? undefined : raw.trim();
}

function readString(env: Env, name: string, fallback: string): string {
  return present(env, name) ?? fallback;
}

function readInt(env: Env, name: string, fallback: number, min = 0): number {
  const raw = present(env, name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new ConfigError(`${name} must be an integer of at least ${min}, got "${raw}"`);
  }
  return value;
}

function readBool(env: Env, name: string, fallback: boolean): boolean {
  const raw = present(env, name);
  if (raw === undefined) return fallback;
  const lower = raw.toLowerCase();
  if (TRUE.includes(lower)) return true;
  if (FALSE.includes(lower)) return false;
  throw new ConfigError(`${name} must be one of ${[...TRUE, ...FALSE].join(", ")}, got "${raw}"`);
}

function readUrl(env: Env, name: string, fallback: string): string {
  const value = readString(env, name, fallback);
  try {
    new URL(value);
  } catch {
    throw new ConfigError(`${name} must be an absolute URL, got "${value}"`);
  }
  return value.replace(/\/+$/, "");
}

export function loadConfig(env: Env = process.env): Config {
  const logLevel = readString(env, "LOG_LEVEL", "info").toLowerCase();
  if (!isLogLevel(logLevel)) {
    throw new ConfigError(`LOG_LEVEL must be debug, info, warn or error, got "${logLevel}"`);
  }
  const defaultPageSize = readInt(env, "DEFAULT_PAGE_SIZE", 20, 1);
  const maxPageSize = readInt(env, "MAX_PAGE_SIZE", 100, 1);
  if (defaultPageSize > maxPageSize) {
    throw new ConfigError(`DEFAULT_PAGE_SIZE (${defaultPageSize}) is larger than MAX_PAGE_SIZE (${maxPageSize})`);
  }
  return {
    port: readInt(env, "PORT", 8080, 1),
    host: readString(env, "HOST", "0.0.0.0"),
    logLevel,
    catalogueBaseUrl: readUrl(env, "CATALOGUE_BASE_URL", "http://catalogue.internal:8080"),
    stockBaseUrl: readUrl(env, "STOCK_BASE_URL", "http://stock.internal:8080"),
    retryAttempts: readInt(env, "RETRY_ATTEMPTS", 2),
    retryBackoffMs: readInt(env, "RETRY_BACKOFF_MS", 100),
    cacheTtlSeconds: readInt(env, "CACHE_TTL_SECONDS", 60),
    defaultPageSize,
    maxPageSize,
    userAgent: readString(env, "USER_AGENT", "catalogue-api/1.4"),
    showOutOfStock: readBool(env, "SHOW_OUT_OF_STOCK", false),
  };
}

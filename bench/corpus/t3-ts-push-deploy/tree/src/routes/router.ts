// A deliberately small router: exact segments and `:name` parameters. It
// also turns errors into answers, so handlers can simply throw.

import { HttpError, UpstreamUnavailableError } from "../http/errors.ts";
import { PaginationError } from "../util/pagination.ts";
import type { Logger } from "../log/logger.ts";
import type { AppRequest, AppResponse, Handler } from "./types.ts";

interface Route {
  method: string;
  parts: string[];
  handler: Handler;
}

function split(path: string): string[] {
  return path.split("?")[0].split("/").filter(Boolean);
}

function match(pattern: string[], parts: string[]): Record<string, string> | null {
  if (pattern.length !== parts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i].startsWith(":")) params[pattern[i].slice(1)] = decodeURIComponent(parts[i]);
    else if (pattern[i] !== parts[i]) return null;
  }
  return params;
}

export class Router {
  private readonly routes: Route[] = [];
  private readonly logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  add(method: string, pattern: string, handler: Handler): this {
    this.routes.push({ method: method.toUpperCase(), parts: split(pattern), handler });
    return this;
  }

  async handle(req: AppRequest): Promise<AppResponse> {
    const parts = split(req.path);
    let pathKnown = false;
    for (const route of this.routes) {
      const params = match(route.parts, parts);
      if (!params) continue;
      pathKnown = true;
      if (route.method !== req.method.toUpperCase()) continue;
      try {
        return await route.handler(req, params);
      } catch (error) {
        return this.failure(req, error);
      }
    }
    return pathKnown
      ? { status: 405, body: { error: "method not allowed" } }
      : { status: 404, body: { error: "not found" } };
  }

  private failure(req: AppRequest, error: unknown): AppResponse {
    if (error instanceof PaginationError) return { status: 400, body: { error: error.message } };
    if (error instanceof HttpError && error.status === 404) return { status: 404, body: { error: "not found" } };
    if (error instanceof HttpError || error instanceof UpstreamUnavailableError) {
      this.logger.warn("upstream failure", { path: req.path, error: error.message });
      return { status: 502, body: { error: "upstream unavailable" } };
    }
    this.logger.error("unhandled error", { path: req.path, error: String(error) });
    return { status: 500, body: { error: "internal error" } };
  }
}

// Builds the application from its Config: one HttpClient per upstream, the
// catalogue service, and the routes. Tests replace fetch, the logger and the
// clock through `deps`.

import { HttpClient } from "./http/client.ts";
import { createLogger } from "./log/logger.ts";
import { CatalogueClient } from "./catalogue/catalogueClient.ts";
import { CatalogueService } from "./catalogue/service.ts";
import { StockClient } from "./stock/stockClient.ts";
import { Router } from "./routes/router.ts";
import { health } from "./routes/health.ts";
import { productRoutes } from "./routes/products.ts";
import type { Config } from "./config.ts";
import type { FetchLike } from "./http/client.ts";
import type { Logger } from "./log/logger.ts";
import type { AppRequest, AppResponse } from "./routes/types.ts";

export interface AppDeps {
  fetchImpl?: FetchLike;
  logger?: Logger;
  now?: () => number;
}

export interface App {
  handle(req: AppRequest): Promise<AppResponse>;
}

export function buildApp(config: Config, deps: AppDeps = {}): App {
  const logger = deps.logger ?? createLogger(config.logLevel);
  const now = deps.now ?? Date.now;
  const upstream = (baseUrl: string) =>
    new HttpClient({
      baseUrl,
      retries: config.retryAttempts,
      backoffMs: config.retryBackoffMs,
      userAgent: config.userAgent,
      fetchImpl: deps.fetchImpl,
      logger,
    });
  const service = new CatalogueService(
    new CatalogueClient(upstream(config.catalogueBaseUrl)),
    new StockClient(upstream(config.stockBaseUrl)),
    { showOutOfStock: config.showOutOfStock, cacheTtlSeconds: config.cacheTtlSeconds, now },
  );
  const products = productRoutes(service, { defaultSize: config.defaultPageSize, maxSize: config.maxPageSize });
  const router = new Router(logger)
    .add("GET", "/healthz", health(now(), now))
    .add("GET", "/v1/products", products.list)
    .add("GET", "/v1/products/:id", products.get);
  return { handle: (req) => router.handle(req) };
}

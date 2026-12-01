import { test } from "node:test";
import assert from "node:assert/strict";
import { ConfigError, loadConfig } from "../src/config.ts";

test("every setting has a default", () => {
  const config = loadConfig({});
  assert.equal(config.port, 8080);
  assert.equal(config.host, "0.0.0.0");
  assert.equal(config.logLevel, "info");
  assert.equal(config.catalogueBaseUrl, "http://catalogue.internal:8080");
  assert.equal(config.stockBaseUrl, "http://stock.internal:8080");
  assert.equal(config.retryAttempts, 2);
  assert.equal(config.retryBackoffMs, 100);
  assert.equal(config.cacheTtlSeconds, 60);
  assert.equal(config.defaultPageSize, 20);
  assert.equal(config.maxPageSize, 100);
  assert.equal(config.userAgent, "catalogue-api/1.4");
  assert.equal(config.showOutOfStock, false);
});

test("settings are read from the environment", () => {
  const config = loadConfig({
    PORT: "9090",
    LOG_LEVEL: "DEBUG",
    RETRY_ATTEMPTS: "0",
    CATALOGUE_BASE_URL: "http://localhost:7001/",
    CACHE_TTL_SECONDS: "0",
    SHOW_OUT_OF_STOCK: "yes",
  });
  assert.equal(config.port, 9090);
  assert.equal(config.logLevel, "debug");
  assert.equal(config.retryAttempts, 0);
  assert.equal(config.catalogueBaseUrl, "http://localhost:7001");
  assert.equal(config.cacheTtlSeconds, 0);
  assert.equal(config.showOutOfStock, true);
});

test("an empty value counts as unset", () => {
  assert.equal(loadConfig({ PORT: "  " }).port, 8080);
});

test("a malformed setting stops start-up with its name", () => {
  assert.throws(() => loadConfig({ PORT: "eighty" }), (e: unknown) => e instanceof ConfigError && /PORT/.test(e.message));
  assert.throws(() => loadConfig({ RETRY_ATTEMPTS: "-1" }), ConfigError);
  assert.throws(() => loadConfig({ LOG_LEVEL: "loud" }), ConfigError);
  assert.throws(() => loadConfig({ SHOW_OUT_OF_STOCK: "maybe" }), ConfigError);
  assert.throws(() => loadConfig({ STOCK_BASE_URL: "stock" }), ConfigError);
  assert.throws(() => loadConfig({ DEFAULT_PAGE_SIZE: "200" }), ConfigError);
});

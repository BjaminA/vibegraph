import { test } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { fakeFetch, json, silent } from "./helpers.ts";
import type { Call } from "./helpers.ts";

const PRODUCTS = [
  { id: "p1", name: "Kettle", category: "kitchen", priceMinor: 2499, currency: "GBP" },
  { id: "p2", name: "Toaster", category: "kitchen", priceMinor: 3199, currency: "GBP" },
  { id: "p3", name: "Teapot", category: "kitchen", priceMinor: 1599, currency: "GBP" },
];
const STOCK: Record<string, number> = { p1: 4, p2: 0 };

function upstreams(call: Call): Response {
  const url = new URL(call.url);
  if (url.host === "catalogue.test" && url.pathname === "/v1/products") {
    return json({ items: PRODUCTS, page: Number(url.searchParams.get("page")), size: 20, total: PRODUCTS.length });
  }
  if (url.host === "catalogue.test" && url.pathname.startsWith("/v1/products/")) {
    const product = PRODUCTS.find((p) => p.id === decodeURIComponent(url.pathname.split("/")[3]));
    return product ? json(product) : json({ error: "no such product" }, 404);
  }
  if (url.host === "stock.test" && url.pathname === "/v2/levels") {
    const { productIds } = JSON.parse(call.body ?? "{}") as { productIds: string[] };
    return json({ levels: productIds.filter((id) => id in STOCK).map((id) => ({ productId: id, available: STOCK[id] })) });
  }
  return json({ error: "unexpected call" }, 500);
}

const config = (extra: Record<string, string> = {}) =>
  loadConfig({ CATALOGUE_BASE_URL: "http://catalogue.test", STOCK_BASE_URL: "http://stock.test", RETRY_ATTEMPTS: "0", ...extra });

const list = { method: "GET", path: "/v1/products", query: {} };

test("a list joins stock levels and hides what is out of stock", async () => {
  const { fetch } = fakeFetch(upstreams);
  const res = await buildApp(config(), { fetchImpl: fetch, logger: silent }).handle(list);
  assert.equal(res.status, 200);
  const body = res.body as { items: { id: string; available: number | null; inStock: boolean | null }[] };
  assert.deepEqual(
    body.items.map((i) => [i.id, i.available, i.inStock]),
    [
      ["p1", 4, true],
      ["p3", null, null],
    ],
  );
});

test("SHOW_OUT_OF_STOCK lists products with no stock", async () => {
  const { fetch } = fakeFetch(upstreams);
  const res = await buildApp(config({ SHOW_OUT_OF_STOCK: "true" }), { fetchImpl: fetch, logger: silent }).handle(list);
  assert.equal((res.body as { items: unknown[] }).items.length, 3);
});

test("the catalogue page is cached, stock is read every time", async () => {
  const { fetch, calls } = fakeFetch(upstreams);
  const app = buildApp(config(), { fetchImpl: fetch, logger: silent, now: () => 0 });
  await app.handle(list);
  await app.handle(list);
  const hosts = calls.map((c) => new URL(c.url).host);
  assert.equal(hosts.filter((h) => h === "catalogue.test").length, 1);
  assert.equal(hosts.filter((h) => h === "stock.test").length, 2);
});

test("one product, and a product the catalogue does not know", async () => {
  const { fetch } = fakeFetch(upstreams);
  const app = buildApp(config(), { fetchImpl: fetch, logger: silent });
  const found = await app.handle({ method: "GET", path: "/v1/products/p2", query: {} });
  assert.equal(found.status, 200);
  assert.equal((found.body as { inStock: boolean }).inStock, false);
  assert.equal((await app.handle({ method: "GET", path: "/v1/products/p9", query: {} })).status, 404);
});

test("a failing upstream answers 502", async () => {
  const { fetch } = fakeFetch(() => json({ error: "down" }, 503));
  const res = await buildApp(config(), { fetchImpl: fetch, logger: silent }).handle(list);
  assert.equal(res.status, 502);
});

test("a page size above the maximum answers 400", async () => {
  const { fetch, calls } = fakeFetch(upstreams);
  const res = await buildApp(config(), { fetchImpl: fetch, logger: silent }).handle({ ...list, query: { size: "500" } });
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
});

test("/healthz calls no upstream", async () => {
  const { fetch, calls } = fakeFetch(upstreams);
  const res = await buildApp(config(), { fetchImpl: fetch, logger: silent }).handle({ method: "GET", path: "/healthz", query: {} });
  assert.equal(res.status, 200);
  assert.equal(calls.length, 0);
});

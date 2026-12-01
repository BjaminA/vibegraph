import { test } from "node:test";
import assert from "node:assert/strict";
import { HttpClient } from "../src/http/client.ts";
import { HttpError, UpstreamUnavailableError } from "../src/http/errors.ts";
import { fakeFetch, json } from "./helpers.ts";

test("getJson sends the query and reads the JSON answer", async () => {
  const { fetch, calls } = fakeFetch(() => json({ ok: 1 }));
  const client = new HttpClient({ baseUrl: "http://up.test/", fetchImpl: fetch, userAgent: "test-agent" });
  assert.deepEqual(await client.getJson("/v1/things", { page: 2, size: undefined }), { ok: 1 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "http://up.test/v1/things?page=2");
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].headers.accept, "application/json");
  assert.equal(calls[0].headers["user-agent"], "test-agent");
});

test("postJson sends a JSON body", async () => {
  const { fetch, calls } = fakeFetch(() => json({ done: true }));
  const client = new HttpClient({ baseUrl: "http://up.test", fetchImpl: fetch });
  assert.deepEqual(await client.postJson("/v2/levels", { productIds: ["a"] }), { done: true });
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].body, '{"productIds":["a"]}');
  assert.equal(calls[0].headers["content-type"], "application/json");
});

test("a 5xx answer is retried, then thrown", async () => {
  const { fetch, calls } = fakeFetch(() => json({ error: "busy" }, 503));
  const client = new HttpClient({ baseUrl: "http://up.test", fetchImpl: fetch, retries: 2, backoffMs: 1 });
  await assert.rejects(client.getJson("/x"), (e: unknown) => e instanceof HttpError && e.status === 503);
  assert.equal(calls.length, 3);
});

test("a 4xx answer is thrown at once", async () => {
  const { fetch, calls } = fakeFetch(() => json({ error: "no such thing" }, 404));
  const client = new HttpClient({ baseUrl: "http://up.test", fetchImpl: fetch, retries: 2, backoffMs: 1 });
  await assert.rejects(client.getJson("/x"), (e: unknown) => e instanceof HttpError && e.status === 404);
  assert.equal(calls.length, 1);
});

test("an upstream that cannot be reached is retried and reported as unavailable", async () => {
  const { fetch, calls } = fakeFetch(() => {
    throw new TypeError("fetch failed");
  });
  const client = new HttpClient({ baseUrl: "http://up.test", fetchImpl: fetch, retries: 1, backoffMs: 1 });
  await assert.rejects(client.getJson("/x"), UpstreamUnavailableError);
  assert.equal(calls.length, 2);
});

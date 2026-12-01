import { test } from "node:test";
import assert from "node:assert/strict";
import { Router } from "../src/routes/router.ts";
import { HttpError, UpstreamUnavailableError } from "../src/http/errors.ts";
import { PaginationError } from "../src/util/pagination.ts";
import { silent } from "./helpers.ts";

const get = (path: string) => ({ method: "GET", path, query: {} });

test("an unknown path is a 404 and a wrong method a 405", async () => {
  const router = new Router(silent).add("GET", "/things", async () => ({ status: 200, body: [] }));
  assert.equal((await router.handle(get("/nothing"))).status, 404);
  assert.equal((await router.handle({ method: "POST", path: "/things", query: {} })).status, 405);
});

test("parameters are decoded", async () => {
  const router = new Router(silent).add("GET", "/things/:id", async (_req, params) => ({ status: 200, body: params }));
  assert.deepEqual((await router.handle(get("/things/a%2Fb"))).body, { id: "a/b" });
});

test("errors become answers", async () => {
  const throwing = (error: unknown) =>
    new Router(silent).add("GET", "/x", async () => {
      throw error;
    });
  assert.equal((await throwing(new PaginationError("bad size")).handle(get("/x"))).status, 400);
  assert.equal((await throwing(new HttpError(404, "http://up.test/x")).handle(get("/x"))).status, 404);
  assert.equal((await throwing(new HttpError(503, "http://up.test/x")).handle(get("/x"))).status, 502);
  assert.equal((await throwing(new UpstreamUnavailableError("http://up.test/x", null)).handle(get("/x"))).status, 502);
  assert.equal((await throwing(new Error("bug")).handle(get("/x"))).status, 500);
});

test("an upstream's error text never reaches the caller", async () => {
  const router = new Router(silent).add("GET", "/x", async () => {
    throw new HttpError(500, "http://internal-host.test/x", "stack trace from internal-host");
  });
  assert.deepEqual((await router.handle(get("/x"))).body, { error: "upstream unavailable" });
});

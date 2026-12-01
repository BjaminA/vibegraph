import assert from "node:assert/strict";
import { test } from "node:test";
import { sign } from "../../../core/src/index.ts";
import { testBasics } from "../../../core/src/testing.ts";
import { createDispatcher } from "./dispatch.ts";

test("a paid invoice is posted to every subscriber, signed with its secret", async () => {
  const sent: { url: string; body: string; headers: Record<string, string> }[] = [];
  const { clock, logger, records } = testBasics();
  const dispatch = createDispatcher({
    subscribers: [
      { name: "ledger", url: "https://ledger.test/hooks", secret: "s1" },
      { name: "crm", url: "https://crm.test/in", secret: "s2" },
    ],
    send: async (url, body, headers) => {
      sent.push({ url, body, headers });
      return { status: 204 };
    },
    logger,
    clock,
  });
  await dispatch("invoice.paid", { invoiceId: "inv_1", paidCents: 10000 });
  assert.deepEqual(sent.map((s) => s.url), ["https://ledger.test/hooks", "https://crm.test/in"]);
  const body = JSON.parse(sent[0].body);
  assert.deepEqual(body, { type: "invoice.paid", occurredAt: "2026-03-01T12:00:00.000Z", data: { invoiceId: "inv_1", paidCents: 10000 } });
  assert.equal(sent[0].headers["x-signature"], sign("s1", sent[0].body));
  assert.equal(sent[1].headers["x-signature"], sign("s2", sent[1].body));
  assert.deepEqual(records, []);
});

test("a subscriber that refuses is logged, and the others still get the event", async () => {
  const urls: string[] = [];
  const { clock, logger, records } = testBasics();
  const dispatch = createDispatcher({
    subscribers: [
      { name: "ledger", url: "https://ledger.test/hooks", secret: "s1" },
      { name: "crm", url: "https://crm.test/in", secret: "s2" },
    ],
    send: async (url) => {
      urls.push(url);
      return { status: url.includes("ledger") ? 503 : 204 };
    },
    logger,
    clock,
  });
  await dispatch("invoice.created", { invoiceId: "inv_2", customerId: "cus_1", totalCents: 500 });
  assert.equal(urls.length, 2);
  assert.deepEqual(records, [
    { level: "warn", message: "delivery refused", fields: { subscriber: "ledger", type: "invoice.created", status: 503 } },
  ]);
});

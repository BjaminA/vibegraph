import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ConflictError } from "../../../core/src/index.ts";
import { captureEvents, TEST_NOW, testBasics } from "../../../core/src/testing.ts";
import { createShipment, markShipped } from "./create.ts";
import { InMemoryShipmentStore } from "./store.ts";

let restore = () => {};
afterEach(() => restore());

const deps = () => ({ shipments: new InMemoryShipmentStore(), ...testBasics() });

test("a shipment is priced from its zone and weight, and announced", async () => {
  const captured = captureEvents();
  restore = captured.restore;
  const shipment = await createShipment(deps(), { orderId: "ord_1", weightGrams: 1500, zone: "eu" });
  assert.equal(shipment.priceCents, 1500);
  assert.deepEqual(captured.events, [
    { name: "shipment.created", payload: { shipmentId: "shp_1", orderId: "ord_1", priceCents: 1500 } },
  ]);
});

test("shipping records the tracking code once", async () => {
  const d = deps();
  const shipment = await createShipment(d, { orderId: "ord_2", weightGrams: 200, zone: "domestic" });
  const after = await markShipped(d, shipment.id, "TRK123");
  assert.equal(after.status, "shipped");
  assert.deepEqual(after.shippedAt, TEST_NOW);
  await assert.rejects(markShipped(d, shipment.id, "TRK999"), ConflictError);
  assert.equal((await d.shipments.get(shipment.id))?.trackingCode, "TRK123");
});

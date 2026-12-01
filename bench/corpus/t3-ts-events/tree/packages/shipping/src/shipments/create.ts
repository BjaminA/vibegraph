import { ConflictError, emit, NotFoundError, ValidationError } from "../../../core/src/index.ts";
import { quoteCents } from "./rates.ts";
import type { Shipment, ShipmentDeps } from "./store.ts";

export async function createShipment(
  deps: ShipmentDeps,
  input: { orderId: string; weightGrams: number; zone: string },
): Promise<Shipment> {
  if (!input.orderId) throw new ValidationError("a shipment needs an order");
  const shipment: Shipment = {
    id: deps.ids.next("shp"),
    orderId: input.orderId,
    weightGrams: input.weightGrams,
    zone: input.zone,
    priceCents: quoteCents(input.zone, input.weightGrams),
    status: "created",
    createdAt: deps.clock.now(),
  };
  await deps.shipments.save(shipment);
  deps.logger.info("shipment created", { shipmentId: shipment.id, orderId: shipment.orderId });
  emit("shipment.created", { shipmentId: shipment.id, orderId: shipment.orderId, priceCents: shipment.priceCents });
  return shipment;
}

export async function markShipped(deps: ShipmentDeps, shipmentId: string, trackingCode: string): Promise<Shipment> {
  if (!trackingCode.trim()) throw new ValidationError("a shipped parcel needs a tracking code");
  const shipment = await deps.shipments.get(shipmentId);
  if (!shipment) throw new NotFoundError("shipment", shipmentId);
  if (shipment.status !== "created") throw new ConflictError(`shipment ${shipmentId} is already ${shipment.status}`);
  shipment.status = "shipped";
  shipment.trackingCode = trackingCode;
  shipment.shippedAt = deps.clock.now();
  await deps.shipments.save(shipment);
  deps.logger.info("shipment shipped", { shipmentId, trackingCode });
  emit("shipment.shipped", { shipmentId, orderId: shipment.orderId, trackingCode });
  return shipment;
}

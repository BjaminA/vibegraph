import type { Clock, IdSource, Logger } from "../../../core/src/index.ts";

export interface Shipment {
  id: string;
  orderId: string;
  weightGrams: number;
  zone: string;
  priceCents: number;
  status: "created" | "shipped";
  createdAt: Date;
  trackingCode?: string;
  shippedAt?: Date;
}

/** Shipments by id. A store hands out copies: a change is kept only once it is saved. */
export interface ShipmentStore {
  get(id: string): Promise<Shipment | undefined>;
  save(shipment: Shipment): Promise<void>;
}

export interface ShipmentDeps {
  shipments: ShipmentStore;
  clock: Clock;
  ids: IdSource;
  logger: Logger;
}

export class InMemoryShipmentStore implements ShipmentStore {
  private readonly byId = new Map<string, Shipment>();

  async get(id: string): Promise<Shipment | undefined> {
    const shipment = this.byId.get(id);
    return shipment && structuredClone(shipment);
  }

  async save(shipment: Shipment): Promise<void> {
    this.byId.set(shipment.id, structuredClone(shipment));
  }
}

// Wires shipping for its process. The API layer imports `shipping` from here.

import {
  createLogger,
  httpSend,
  isLevel,
  parseSubscribers,
  randomIds,
  setEventSink,
  systemClock,
} from "../../core/src/index.ts";
import { InMemoryShipmentStore, type ShipmentDeps } from "./shipments/store.ts";
import { createDispatcher } from "./webhooks/dispatch.ts";

const env = process.env;
const level = isLevel(env.SHIPPING_LOG_LEVEL) ? env.SHIPPING_LOG_LEVEL : "info";
const logger = createLogger({ service: "shipping", level });

const subscribers = parseSubscribers(env.SHIPPING_WEBHOOKS, env, "SHIPPING");
setEventSink(createDispatcher({ subscribers, send: httpSend, logger, clock: systemClock }));

export const shipping: ShipmentDeps = {
  shipments: new InMemoryShipmentStore(),
  clock: systemClock,
  ids: randomIds(),
  logger,
};

logger.info("shipping ready", { subscribers: subscribers.map((s) => s.name) });

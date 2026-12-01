// Wires billing for its process: where invoices are kept, the clock, ids, logs,
// and where its events go. The API layer imports `billing` from here.

import {
  createLogger,
  httpSend,
  isLevel,
  parseSubscribers,
  randomIds,
  setEventSink,
  systemClock,
} from "../../core/src/index.ts";
import type { InvoiceDeps } from "./invoices/invoice.ts";
import { InMemoryInvoiceStore } from "./invoices/store.ts";
import { createDispatcher } from "./webhooks/dispatch.ts";

const env = process.env;
const level = isLevel(env.BILLING_LOG_LEVEL) ? env.BILLING_LOG_LEVEL : "info";
const logger = createLogger({ service: "billing", level });

const subscribers = parseSubscribers(env.BILLING_WEBHOOKS, env, "BILLING");
setEventSink(createDispatcher({ subscribers, send: httpSend, logger, clock: systemClock }));

export const billing: InvoiceDeps = {
  invoices: new InMemoryInvoiceStore(),
  clock: systemClock,
  ids: randomIds(),
  logger,
};

logger.info("billing ready", { subscribers: subscribers.map((s) => s.name) });

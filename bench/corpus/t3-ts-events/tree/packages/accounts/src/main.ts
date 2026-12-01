// Wires accounts for its process. The API layer imports `accounts` from here.

import {
  createLogger,
  httpSend,
  isLevel,
  parseSubscribers,
  randomIds,
  setEventSink,
  systemClock,
} from "../../core/src/index.ts";
import { InMemoryAccountStore, type AccountDeps } from "./accounts/store.ts";
import { createDispatcher } from "./webhooks/dispatch.ts";

const env = process.env;
const level = isLevel(env.ACCOUNTS_LOG_LEVEL) ? env.ACCOUNTS_LOG_LEVEL : "info";
const logger = createLogger({ service: "accounts", level });

const subscribers = parseSubscribers(env.ACCOUNTS_WEBHOOKS, env, "ACCOUNTS");
setEventSink(createDispatcher({ subscribers, send: httpSend, logger, clock: systemClock }));

export const accounts: AccountDeps = {
  accounts: new InMemoryAccountStore(),
  clock: systemClock,
  ids: randomIds(),
  logger,
};

logger.info("accounts ready", { subscribers: subscribers.map((s) => s.name) });

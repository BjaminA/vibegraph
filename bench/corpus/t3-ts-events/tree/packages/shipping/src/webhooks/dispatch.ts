import { deliver, type DeliveryOptions, type EventSink } from "../../../core/src/index.ts";
import { EVENT_TYPES } from "../events.ts";

/** The sink shipping's main installs: each event goes to every subscriber. */
export function createDispatcher(opts: DeliveryOptions): EventSink {
  const published = new Set<string>(EVENT_TYPES);
  return async (name, payload) => {
    if (!published.has(name)) return;
    await deliver(opts, name, payload);
  };
}

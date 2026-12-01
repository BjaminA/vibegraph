export type EventPayload = Readonly<Record<string, unknown>>;

/** Receives every event the process emits. */
export type EventSink = (name: string, payload: EventPayload) => void | Promise<void>;

let sink: EventSink = () => {};

/**
 * Announces that something happened, from anywhere in a service:
 * `emit("invoice.paid", { invoiceId, paidCents })`. Where events go is decided
 * once per process, by its main, with setEventSink.
 */
export function emit(name: string, payload: EventPayload): void {
  void sink(name, payload);
}

/** Replaces the sink and returns a function that puts the previous one back. */
export function setEventSink(next: EventSink): () => void {
  const previous = sink;
  sink = next;
  return () => {
    sink = previous;
  };
}

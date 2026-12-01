import { fixedClock, type Clock } from "./clock.ts";
import { setEventSink, type EventPayload } from "./emit.ts";
import { sequentialIds, type IdSource } from "./ids.ts";
import type { Level, Logger } from "./logger.ts";

/** The time tests run at unless they say otherwise. */
export const TEST_NOW = new Date("2026-03-01T12:00:00Z");

export interface CapturedEvent {
  name: string;
  payload: EventPayload;
}

/** Keeps every event emitted until `restore()` is called. */
export function captureEvents(): { events: CapturedEvent[]; restore: () => void } {
  const events: CapturedEvent[] = [];
  const restore = setEventSink((name, payload) => {
    events.push({ name, payload });
  });
  return { events, restore };
}

export interface LogRecord {
  level: Level;
  message: string;
  fields?: Record<string, unknown>;
}

export function recordingLogger(): { logger: Logger; records: LogRecord[] } {
  const records: LogRecord[] = [];
  const log = (level: Level) => (message: string, fields?: Record<string, unknown>) => {
    records.push({ level, message, fields });
  };
  return { logger: { debug: log("debug"), info: log("info"), warn: log("warn"), error: log("error") }, records };
}

/** The dependencies every operation takes, for tests: a fixed clock, sequential ids, logs kept. */
export function testBasics(now: Date = TEST_NOW): { clock: Clock; ids: IdSource; logger: Logger; records: LogRecord[] } {
  const { logger, records } = recordingLogger();
  return { clock: fixedClock(now), ids: sequentialIds(), logger, records };
}

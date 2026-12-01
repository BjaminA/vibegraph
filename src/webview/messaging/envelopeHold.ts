// The files and threads the page holds, so a project update sent as a delta
// (shared/envelope_delta.ts) becomes the whole envelope again before anything
// reads it: every consumer of `project-update` sees the shape it always did.
// A delta the held set cannot answer asks the server for the whole.

import { applyEnvelopeDelta, type EnvelopeDelta, type Held } from "../../shared/envelope_delta";
import { bridge } from "../types";

let held: Held | null = null;

/** The whole envelope for this update, or null (the whole has been asked for). */
export function absorbEnvelope<T extends { files?: Record<string, unknown>; threads?: unknown[] }>(payload: T & Partial<EnvelopeDelta>): T | null {
  if (payload.delta) {
    const r = applyEnvelopeDelta(held, payload as unknown as EnvelopeDelta);
    if (!r) { bridge.postMessage({ type: "project-full-get" } as never); return null; }
    const { delta: _d, filesChanged: _fc, filesRemoved: _fr, threadOrder: _o, threadsChanged: _tc, ...rest } = payload;
    held = { files: r.files, threads: r.threads as Held["threads"] };
    return { ...rest, files: r.files, threads: r.threads } as unknown as T;
  }
  held = { files: payload.files ?? {}, threads: (payload.threads ?? []) as Held["threads"] };
  return payload;
}

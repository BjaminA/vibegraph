// /healthz: the process is up. It calls no upstream, so a slow catalogue
// never makes the service look dead.

import type { AppResponse } from "./types.ts";

export function health(startedAt: number, now: () => number = Date.now) {
  return async (): Promise<AppResponse> => ({
    status: 200,
    body: { ok: true, uptimeSeconds: Math.floor((now() - startedAt) / 1000) },
  });
}

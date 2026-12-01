// The ops tool: `npm run ops -- <command> [options]`.

import { createLogger, dispatch, isLevel, loadConfig, stdoutOutput, systemClock } from "../../core/src/index.ts";
import { COMMANDS } from "./commands/index.ts";
import type { HealthProbe, WorkerPool } from "./services.ts";

const config = loadConfig(process.env);
const logger = createLogger({ name: "ops", level: isLevel(config.LOG_LEVEL) ? config.LOG_LEVEL : "info" });

/** GETs <target>/healthz; anything but a 2xx within five seconds is down. */
const httpProbe: HealthProbe = {
  async check(target) {
    const started = systemClock.now().getTime();
    const res = await fetch(new URL("/healthz", target), { signal: AbortSignal.timeout(5000) });
    const latencyMs = systemClock.now().getTime() - started;
    return res.ok ? { ok: true, latencyMs } : { ok: false, latencyMs, detail: `HTTP ${res.status}` };
  },
};

/** The control plane's worker API; it records who drained what. */
function controlPlanePool(base: string | undefined): WorkerPool {
  const url = (path: string) => {
    if (base === undefined) throw new Error("TOOLBOX_CONTROL_PLANE_URL is not set");
    return new URL(path, base);
  };
  return {
    async workers() {
      const res = await fetch(url("/workers"));
      if (!res.ok) throw new Error(`control plane: HTTP ${res.status}`);
      return (await res.json()) as string[];
    },
    async drain(worker) {
      const res = await fetch(url(`/workers/${encodeURIComponent(worker)}/drain`), { method: "POST" });
      if (!res.ok) throw new Error(`control plane: HTTP ${res.status}`);
    },
  };
}

const targets = (config.TARGETS ?? "").split(",").map((t) => t.trim()).filter(Boolean);

process.exitCode = await dispatch(COMMANDS, process.argv.slice(2), {
  logger,
  clock: systemClock,
  out: stdoutOutput,
  services: { probe: httpProbe, pool: controlPlanePool(config.CONTROL_PLANE_URL), targets },
});

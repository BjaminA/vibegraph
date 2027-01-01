// HOW LONG ONE BUILD MAY TAKE (2026-12-29). A hook has a
// limit set by the program that runs it, and at that limit it is killed with
// nothing said. A build given a deadline stops itself first, between two
// stages or by ending the child it waits for, and says so by name; what it had
// finished is already saved (envelope_progress.mjs). No deadline, no limit:
// `check` and `export` run to the end as before.

export class OutOfTime extends Error {
  constructor(stage) {
    super(`stopped at its time budget (${stage})`);
    this.name = "OutOfTime";
    this.stage = stage;
  }
}

/** Was this build stopped by its own budget? By name: a bundle may hold two copies of the class. */
export const isOutOfTime = (e) => e?.name === "OutOfTime";

/**
 * @param {{ deadline?: number | null, now?: () => number, onStage?: ((stage: string) => void) | null }} [opts]
 *   deadline: milliseconds on `now`'s clock. onStage: told each stage as it starts (tests stop a build there).
 */
export function buildBudget({ deadline = null, now = Date.now, onStage = null } = {}) {
  return {
    /** Call before starting a stage: throws once the deadline has passed. */
    check(stage) {
      onStage?.(stage);
      if (deadline !== null && now() >= deadline) throw new OutOfTime(stage);
    },
    /** spawnSync options that end the child at the deadline. */
    spawnLimit: () => (deadline === null ? {} : { timeout: Math.max(1, Math.ceil(deadline - now())), killSignal: "SIGKILL" }),
    /** Throws when that is how the child ended. */
    ended(result, stage) { if (deadline !== null && result.error?.code === "ETIMEDOUT") throw new OutOfTime(stage); },
  };
}

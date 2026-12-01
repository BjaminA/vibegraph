export interface ProbeResult {
  readonly ok: boolean;
  readonly latencyMs: number;
  readonly detail?: string;
}

/** Checks one target. The entry point's probe calls its health endpoint. */
export interface HealthProbe {
  check(target: string): Promise<ProbeResult>;
}

/** The job workers, as the control plane knows them. */
export interface WorkerPool {
  workers(): Promise<string[]>;
  /** The worker takes no new jobs and finishes what it has. */
  drain(worker: string): Promise<void>;
}

export interface OpsServices {
  readonly probe: HealthProbe;
  readonly pool: WorkerPool;
  readonly targets: readonly string[];
}

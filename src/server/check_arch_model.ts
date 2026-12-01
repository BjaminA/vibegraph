// The architecture model for the stated-rule checks (2026-11-02, M-BROKER): a
// `broker-allows` rule reads the map's broker boxes. The check facts take this
// builder as an input (quality/facts.ts `archModel`) instead of importing the
// map, which reads them; built once, only when such a rule asks.

import { archModelForEnvelope } from "./arch_envelope.ts";
import { buildCrossingIndex } from "./crossings.ts";
import type { StackIndex } from "./stack.ts";
import type { ArchModelRecord } from "../shared/protocol.ts";

export const archModelForChecks = (env: unknown, root: string) => (stack: StackIndex): ArchModelRecord | null =>
  archModelForEnvelope(env as never, stack, buildCrossingIndex(env as never), root);

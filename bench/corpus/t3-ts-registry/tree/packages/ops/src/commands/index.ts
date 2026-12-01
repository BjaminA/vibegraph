import type { CommandMap } from "../../../core/src/index.ts";
import type { OpsServices } from "../services.ts";
import { drain } from "./drain.ts";
import { health } from "./health.ts";

export const COMMANDS: CommandMap<OpsServices> = {
  drain,
  health,
};

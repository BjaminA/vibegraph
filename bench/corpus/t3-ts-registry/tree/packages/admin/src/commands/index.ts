import type { CommandMap } from "../../../core/src/index.ts";
import type { AdminServices } from "../sessions/store.ts";
import { list } from "./list.ts";
import { revoke } from "./revoke.ts";
import { stats } from "./stats.ts";

export const COMMANDS: CommandMap<AdminServices> = {
  list,
  revoke,
  stats,
};

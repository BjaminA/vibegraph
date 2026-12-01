// The one place a relay command is built. Which command the relay receives is
// decided where the app is deployed, not here: RELAY_RUN_PATH unset is what
// ships today.
const RUN_PATH = process.env.RELAY_RUN_PATH;

export function buildCommand(target: string, args: string[]) {
  if (RUN_PATH) {
    return { cmd: "tool-public", args: [target, ...args] };
  }
  return { cmd: "bash", args };
}

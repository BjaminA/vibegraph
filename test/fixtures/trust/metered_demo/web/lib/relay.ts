import { RelayClient } from "@acme/relay-client";

const client = new RelayClient({ url: process.env.RELAY_URL });

/** Run backend work through the relay: the command name, then its arguments. */
export async function run(command: string, args: string[]) {
  return client.command(command, args);
}

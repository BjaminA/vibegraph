import { RelayClient } from "@acme/relay-web";

const client = new RelayClient({ url: process.env.RELAY_URL });

/** Hand the service a command name and its arguments; it starts the command on its host. */
export async function run(command: string, args: string[]) {
  return client.command(command, args);
}

/** Send a command another module built (lib/commands.ts). */
export async function send(built: { cmd: string; args: string[] }) {
  return client.command(built.cmd, built.args);
}

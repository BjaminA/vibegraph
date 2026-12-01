import { RelayClient } from "@acme/relay-client";

const client = new RelayClient({ url: process.env.RELAY_URL });

/** Run a backend script on the host, through the relay. */
export async function runJob(script: string, arg: string) {
  return client.command("bash", [script, arg]);
}

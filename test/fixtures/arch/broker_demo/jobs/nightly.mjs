#!/usr/bin/env node
// The nightly job reaches the same service over its gRPC client, loaded at run time.
const { RelayClient } = await import("@acme/relay-grpc");

const client = new RelayClient({ config: process.env.RELAY_CONFIG });
await client.command("tool-metered", ["nightly"]);

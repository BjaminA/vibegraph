#!/usr/bin/env node
// Every way this client says where a request goes, one call each
// (scripts/effect_target.py reads them; test/system_targets.test.mjs pins it).
const BASE = process.env.API_BASE ?? "";

function pick(): string {
  return process.argv[2] ?? "";
}

async function main() {
  await fetch("/api/items");
  await fetch(`${BASE}/api/orders`, { method: "POST" });
  await fetch("https://status.example.org/v1/ping");
  await fetch(`${process.env.RELAY ?? "https://relay.example.net"}/hop`);
  await fetch("/api/missing");
  const url = pick();
  await fetch(url);
  // a local named like an http client
  const got = new Set<string>();
  got.has("x");
  (async () => {
    // warm the cache before the first read
  })();
}

main();

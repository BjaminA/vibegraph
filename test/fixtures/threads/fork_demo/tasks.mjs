#!/usr/bin/env node
// Callbacks handed to project helpers no table names.
import { each, onTap, relay, remember } from "./helpers.mjs";

async function main(buttons, urls) {
  for (const b of buttons) onTap(b, () => fetch("https://example.com/api/tap"));
  for (const u of urls) each([u], (x) => fetch(x));
  for (const u of urls) remember(() => fetch(u));
  for (const u of urls) relay(() => fetch(u));
  for (const u of urls) mystery(() => fetch(u));
}

main([], []);

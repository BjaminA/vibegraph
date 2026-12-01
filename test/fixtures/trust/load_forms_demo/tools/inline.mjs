import { createRequire } from "node:module";

const load = createRequire(import.meta.url);

export function start() {
  return load("@acme/client").start();
}

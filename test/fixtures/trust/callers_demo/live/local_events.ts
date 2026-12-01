// NOT a source: an in-process event emitter carries this program's own
// values, and the caller table has no row for it. A Map's .get is not a route.
import { EventEmitter } from "node:events";
import { execSync } from "node:child_process";
import express from "express";

const bus = new EventEmitter();
bus.on("message", (data) => {
  execSync(`echo ${data}`);
});

const cache = new Map<string, string>();
export function cached(key: string): string | undefined {
  return cache.get(key);
}

export const router = express.Router();

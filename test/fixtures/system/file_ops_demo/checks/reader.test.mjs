import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();

test("the worker answers by postMessage", () => {
  const text = fs.readFileSync(path.join(ROOT, "ui/reader-worker.js"), "utf8");
  assert.match(text, /postMessage/);
});

test("the worker runs in a sandbox", () => {
  vm.runInContext(fs.readFileSync("ui/reader-worker.js", "utf8"), vm.createContext({}));
});

// M-BROKER.1 (2026-11-02) — a package loaded at run time is an import. A
// field review found `const { Client } = await import("<a platform's gRPC
// client>")` read as a plain assignment: the stack never saw the package, and
// `new Client(…)` was attributed to nothing. And a destructured `require`
// bound the pattern's own text, `"{ readFile }"`, which matched no call.
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { buildStackIndex } from "../src/server/stack.ts";
import { buildCrossingIndex } from "../src/server/crossings.ts";
import { importBindings, localBindings, attributeBoundary } from "../src/shared/stack_attribution.ts";

const ROOT = "test/fixtures/jsts/dynamic_demo";
const env = buildPolyglotEnvelope(ROOT).envelope;
const nodesOf = (f) => env.files[f].nodes;

test("`await import(\"pkg\")` bound to names is an import_from, marked dynamic; a relative or computed one is left as it was", () => {
  const imp = nodesOf("ask.mjs").find((n) => n.type === "import_from");
  assert.deepEqual([imp.module, imp.names, imp.dynamic], ["openai", ["OpenAI", "APIError as Failure"], true]);
  const loads = nodesOf("ask.mjs").filter((n) => n.callTarget === "import").map((n) => n.name);
  assert.deepEqual(loads, ["plugins", "extra"], "a project file and a computed path stay assignments (the linker's dynamic path)");
});

test("a destructured `require` binds the names it lists, not the pattern's text", () => {
  const imp = nodesOf("legacy.cjs").find((n) => n.type === "import_from");
  assert.deepEqual([imp.module, imp.names], ["node:fs/promises", ["readFile"]]);
});

test("the stack sees the package, and a client constructed from it carries the round trip", () => {
  const stack = buildStackIndex(env, ROOT);
  const openai = stack.tools.find((t) => t.tool === "openai");
  assert.deepEqual([openai?.role, openai?.files], ["model-api", ["ask.mjs"]]);
  const nodes = nodesOf("ask.mjs");
  const imports = importBindings(nodes, "jsts");
  assert.deepEqual(imports.map((b) => [b.binding, b.spec]), [["OpenAI", "openai"], ["Failure", "openai"]]);
  const a = attributeBoundary({ language: "jsts", label: "ai.chat.completions.create", kind: "dynamic", file: "ask.mjs", imports, locals: localBindings(nodes, "jsts"), stack });
  assert.deepEqual([a?.tool, a?.how], ["openai", "client-instance"]);
});

test("a load is still never a command hop", () => {
  assert.deepEqual(buildCrossingIndex(env).all.filter((h) => h.kind === "command"), []);
});

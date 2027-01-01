// State keyed by the wrong thing (2026-10-23, src/server/keyed_state.ts, from
// a field review: every signed-in user of a chat shared one server-side
// conversation, a module-level Map keyed by a client-sent field defaulting to
// "default", while the handler had verified the caller one call earlier).
// Fixture test/fixtures/trust/keyed_demo.
//
//   npm run test:keyed-state
import "./helpers/private_tmp.mjs";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPolyglotEnvelope } from "../scripts/regen_polyglot.mjs";
import { keyedStateFindings, formatKeyedState } from "../src/server/keyed_state.ts";
import { projectFindings } from "../scripts/findings.mjs";

const ROOT = "test/fixtures/trust/keyed_demo";
let env, found, cache;
before(() => {
  cache = mkdtempSync(join(tmpdir(), "vg-keyed-cache-"));
  process.env.VG_CACHE_DIR = cache;
  env = buildPolyglotEnvelope(ROOT, { skipSystem: true }).envelope;
  found = keyedStateFindings(env.files);
});
after(() => { rmSync(cache, { recursive: true, force: true }); delete process.env.VG_CACHE_DIR; });

test("a shared map keyed by a client field defaulting to a constant, with the caller verified, is found once", () => {
  const chat = found.filter((f) => f.file === "app/chat/route.ts");
  assert.equal(chat.length, 1, "its get and its set are one finding");
  assert.equal(chat[0].keyKind, "constant");
  assert.equal(chat[0].identity.name, "gate");
  assert.match(formatKeyedState(chat[0]), /keyed by `sessionId \(from the request, defaulting to "default"\)`.*every caller shares one entry/);
});

test("keyed by the identity, or with no identity anywhere, is not a finding; Python too", () => {
  assert.equal(found.find((f) => f.file === "app/notes/route.ts"), undefined, "keyed by gate.email");
  assert.equal(found.find((f) => f.file === "app/lookup/route.ts"), undefined, "a public cache: nobody's identity");
  const py = found.find((f) => f.file === "svc/jobs.py");
  assert.equal(py.key, '"latest"');
  assert.equal(py.identity.via, "current_user");
  assert.equal(found.length, 2);
});

test("it is a finding the hook and `findings` read", () => {
  const f = projectFindings(env, ROOT).find((x) => x.id === "keyed-state:app/chat/route.ts:POST:conversations");
  assert.equal(f.severity, "high");
  assert.match(f.title, /`conversations` is shared across requests and keyed by a constant, not by the verified caller \(gate\)/);
  assert.match(f.suggestedRule, /keyed by the verified caller/);
});

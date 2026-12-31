#!/usr/bin/env node
// Writes the freeze into bench/arch/1b-protocol.json: the hashes of the method
// and of the held-out set, and the commit they were taken at. Run once, before
// the held-out set is opened. It prints no label and no fixture content.
//
//   node --experimental-strip-types --no-warnings bench/arch/freeze1b.mjs
//
// Exit: 0 frozen; 2 refused (already frozen, uncommitted method, or no held-out set).

import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CANDIDATE_PARAMETERS } from "../../src/server/arch_candidates_types.ts";
import { LEIDEN_PARAMETERS } from "./leiden.mjs";
import { REPO } from "./pipeline.mjs";
import { HELD_OUT, METHOD_FILES, PROTOCOL, hashHeldOut, hashMethod, readProtocol } from "./protocol1b.mjs";

const git = (...args) => { const r = spawnSync("git", args, { cwd: REPO, encoding: "utf-8" }); if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr.trim()}`); return r.stdout.trim(); };

function main() {
  const protocol = readProtocol();
  if (!protocol) throw new Error(`${PROTOCOL} is missing`);
  if (protocol.freeze.method) throw new Error("already frozen: a later change goes in laterChanges, with its reason and effect");
  if (!existsSync(join(REPO, HELD_OUT))) throw new Error(`${HELD_OUT} is missing: the freeze covers the method and the held-out set together`);
  const dirty = git("status", "--porcelain", "--", ...METHOD_FILES);
  if (dirty) throw new Error(`the method has uncommitted changes, so no commit holds what would be frozen:\n${dirty}`);
  for (const [name, now] of [["simple", CANDIDATE_PARAMETERS], ["leiden", LEIDEN_PARAMETERS]]) {
    for (const [k, v] of Object.entries(now)) if (protocol.parameters[name][k]?.value !== v) throw new Error(`the protocol gives ${name}.${k} as ${protocol.parameters[name][k]?.value} and the code has ${v}`);
  }
  protocol.freeze = { commit: git("rev-parse", "HEAD"), at: new Date().toISOString(), method: hashMethod(), heldOut: hashHeldOut() };
  writeFileSync(join(REPO, PROTOCOL), `${JSON.stringify(protocol, null, 2)}\n`);
  console.log(`frozen at ${protocol.freeze.commit}`);
  console.log(`  method        ${protocol.freeze.method.sha256} (${METHOD_FILES.length} files)`);
  console.log(`  held-out set  ${protocol.freeze.heldOut.sha256} (${Object.keys(protocol.freeze.heldOut.files).length} files)`);
}

try { main(); } catch (e) { process.stderr.write(`freeze1b: ${e.message}\n`); process.exitCode = 2; }

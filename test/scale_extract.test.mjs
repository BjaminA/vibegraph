// The thread batch at scale (2026-11-11). On a 900-file project with 8,101
// threads the CLI's envelope build ran out of memory in a 4 GB box after
// about an hour. Three causes, each pinned here:
//   1. the extractor rescanned a file's whole node list on every lookup
//      (walk_container_chain alone rebuilt a by-id map ~300,000 times in a
//      100-seed batch). One index per IR now, and the answers stay the same:
//      the parser can emit siblings sharing a structural id, and find_node
//      answered with the FIRST while the chain walk's map kept the LAST;
//   2. the CLI held the whole 1.4 GB output in spawnSync's buffer; the child
//      now writes to a file read back in chunks (runLines);
//   3. the parsed lines repeated the same strings thread after thread; the
//      one reader (src/server/ndjson.ts) interns them.
// Output identity at scale was checked against the previous extractor on
// 1,000 seeds of that project; the thread snapshots pin it on the fixtures.
//
//   npm run test:scale-extract
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { NdjsonReader } from "../src/server/ndjson.ts";
import { runLines } from "../scripts/regen_polyglot.mjs";

test("the reader interns as it parses: values equal a plain parse, across chunk boundaries", () => {
  const items = [
    { id: "m/f.fn/call@0", file: "src/a.py", nodes: [{ label: "run()", file: "src/a.py" }], n: 3, ok: true, nil: null },
    { id: "m/g.fn", file: "src/a.py", nodes: [{ label: "run()", file: "src/b.py" }], list: ["src/a.py", "src/a.py"] },
  ];
  const text = items.map((x) => JSON.stringify(x)).join("\n") + "\n";
  const r = new NdjsonReader();
  for (let i = 0; i < text.length; i += 7) r.push(Buffer.from(text.slice(i, i + 7)));
  r.end();
  assert.deepEqual(r.items, items);
  assert.equal(r.bad, 0);
});

test("runLines reads the child's lines from a file, including a line longer than one chunk", () => {
  const big = 17 * 1024 * 1024; // past the 16 MB read chunk
  const script = `process.stdout.write(JSON.stringify({a:1})+"\\n"+JSON.stringify({s:"x".repeat(${big})})+"\\n"+JSON.stringify({b:2})+"\\n")`;
  const out = runLines({ bin: process.execPath, argv: ["-e", script] }, { input: "", cwd: process.cwd(), pipeline: {} });
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], { a: 1 });
  assert.equal(out[1].s.length, big);
  assert.deepEqual(out[2], { b: 2 });
  assert.throws(() => runLines({ bin: process.execPath, argv: ["-e", "process.stdout.write('{\"a\":1}\\nnot json\\n')"] }, { input: "", cwd: process.cwd(), pipeline: {} }), /1 line\(s\) that are not JSON/);
  assert.throws(() => runLines({ bin: process.execPath, argv: ["-e", "process.stderr.write('boom'); process.exit(3)"] }, { input: "", cwd: process.cwd(), pipeline: {} }), /failed: boom/);
});

test("the extractor's index answers as the scans did: first for find_node, last for the chain walk", () => {
  const py = `
import sys; sys.path.insert(0, "scripts")
import extract_thread as t
ir = {"nodes": [
  {"id": "m/f.fn", "type": "function_def", "name": "f", "parentId": None},
  {"id": "m/f.fn/if@0", "type": "if_stmt", "parentId": "m/f.fn"},
  {"id": "m/f.fn/try@0", "type": "try_stmt", "parentId": "m/f.fn"},
  {"id": "m/f.fn/x", "type": "assignment", "parentId": "m/f.fn/if@0", "tag": "first"},
  {"id": "m/f.fn/x", "type": "assignment", "parentId": "m/f.fn/try@0", "tag": "last"},
  {"id": "m/g.fn", "type": "function_def", "name": "g", "parentId": None},
  {"id": "m/g2.fn", "type": "function_def", "name": "g", "parentId": None},
  {"id": "m/imp", "type": "import_from", "module": "os", "names": ["path as p"]},
], "edges": []}
print(t.find_node(ir, "m/f.fn/x")["tag"])
print([a["id"] for a in t.walk_container_chain(ir, "m/f.fn/x")])
c = t.walk_container_chain(ir, "m/f.fn/x"); c.append("mutated")
print(len(t.walk_container_chain(ir, "m/f.fn/x")))
print(t.resolve_same_file(ir, "g"), t.imported_name_map(ir))
m = t.imported_name_map(ir); m["z"] = "zz"; print("z" in t.imported_name_map(ir))
print([n["id"] for n in t.descendants(ir, "m/f.fn")])
`;
  const r = spawnSync("python3", ["-c", py], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split("\n"), [
    "first",
    "['m/f.fn/try@0']",
    "1",
    "m/g.fn {'p': 'os'}",
    "False",
    "['m/f.fn/if@0', 'm/f.fn/try@0', 'm/f.fn/x', 'm/f.fn/x']",
  ]);
});

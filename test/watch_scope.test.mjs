// What the watcher re-parses for (2026-10-23, from a field review: after each
// ratification the viewer re-ran a full pass of minutes with no source
// changed). The watcher asked only `.vibegraphignore` and the file's kind, so
// the architecture page VibeGraph rewrites under .vibegraph/knowledge/ after a
// decision read as a changed page, and a `.js` under node_modules or build
// output would too. Pinned against the built server: those writes re-parse
// nothing; a page and a Python file of the project still do.
//
//   npm run build && npm run test:watch-scope
import "./helpers/private_tmp.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { walkVisits } from "../src/server/source_walk.ts";
import { projectIgnore } from "../src/server/project_ignore.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const tmp = mkdtempSync(join(tmpdir(), "vg-watch-"));
const proj = join(tmp, "p");
mkdirSync(join(proj, "app"), { recursive: true });
mkdirSync(join(proj, "web"), { recursive: true });
writeFileSync(join(proj, "app", "main.py"), "def main():\n    return 1\n\n\nif __name__ == \"__main__\":\n    main()\n");
writeFileSync(join(proj, "web", "index.html"), "<html><body><script>\nfunction hello() { return fetch('/api/x'); }\nhello();\n</script></body></html>\n");
writeFileSync(join(proj, ".vibegraphignore"), "vendor/\n");
let server = null;
let log = "";
after(() => { server?.kill("SIGTERM"); rmSync(tmp, { recursive: true, force: true }); });

const until = async (pred, ms, what) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (pred()) return; await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`timed out waiting for ${what}\n--- server log ---\n${log.slice(-3000)}`);
};

test("the walk's own rule: dot folders, npm's folder, build output and ignored folders are not visited", () => {
  const ig = projectIgnore(proj);
  for (const rel of [".vibegraph/knowledge/architecture.html", ".vibegraph/constraints.json", ".git/hooks/x.js", "node_modules/pkg/index.js", "web/node_modules/pkg/a.mjs", "vendor/lib.py"]) assert.equal(walkVisits(rel, ig), false, rel);
  for (const rel of ["app/main.py", "web/index.html", "web/app.js"]) assert.equal(walkVisits(rel, ig), true, rel);
});

test("decisions, the export, dependencies and build output re-parse nothing; the project's page and code do", async () => {
  server = spawn(process.execPath, [join(ROOT, "dist", "server.js"), proj], {
    cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PORT: "4319", VG_TRACE_WATCH: "1", VG_CACHE_DIR: join(tmp, "cache"), PYTHONPATH: ".pydeps", VG_CLAUDE_BIN: "false" },
  });
  server.stdout.on("data", (d) => { log += d; });
  server.stderr.on("data", (d) => { log += d; });
  await until(() => /\[Project\] full pass/.test(log), 60_000, "the boot pass");
  await new Promise((r) => setTimeout(r, 1500));
  const before = log.length;
  // what a ratification and an install write
  mkdirSync(join(proj, ".vibegraph", "knowledge"), { recursive: true });
  writeFileSync(join(proj, ".vibegraph", "knowledge", "architecture.html"), "<html><script>var a = 1;</script></html>");
  writeFileSync(join(proj, ".vibegraph", "constraints.json"), JSON.stringify({ version: "1", constraints: [] }));
  mkdirSync(join(proj, "node_modules", "pkg"), { recursive: true });
  writeFileSync(join(proj, "node_modules", "pkg", "index.js"), "module.exports = 1;\n");
  mkdirSync(join(proj, "build"), { recursive: true });
  writeFileSync(join(proj, "build", "out.mjs"), "export const x = 1;\n");
  await new Promise((r) => setTimeout(r, 2500));
  const quiet = log.slice(before);
  assert.doesNotMatch(quiet, /\[Watch\] re-parse for/, quiet);
  assert.doesNotMatch(quiet, /\[Project\] full pass/, quiet);
  // the project's own page and code still re-parse
  appendFileSync(join(proj, "web", "index.html"), "<!-- edit -->\n");
  await until(() => /\[Watch\] re-parse for web\/index\.html/.test(log.slice(before)), 10_000, "the page's re-parse");
  appendFileSync(join(proj, "app", "main.py"), "\n# edit\n");
  await until(() => /\[Watch\] re-parse for app\/main\.py/.test(log.slice(before)), 10_000, "the module's re-parse");
});

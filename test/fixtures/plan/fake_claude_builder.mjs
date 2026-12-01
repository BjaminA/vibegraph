#!/usr/bin/env node
// A stand-in for Claude Code in test:e2e-arch-building (VG_CLAUDE_BIN): one
// turn that writes web/serve.sh (a script with a main, so the map gains a box
// and the plan's dashboard, at web/, is realised), then holds the turn open
// until the spec writes .vibegraph/fake-builder-go, so the spec decides when
// the build ends. Every write is removed by the spec.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const SCRIPT = "#!/usr/bin/env bash\n# Serve the dashboard's static page.\n\nmain() {\n  echo \"serving web/\"\n}\n\nmain \"$@\"\n";
const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");

function build() {
  const file = join(process.cwd(), "web", "serve.sh");
  out({ type: "assistant", message: { content: [{ type: "text", text: "Writing the dashboard's serve script." }] } });
  out({ type: "assistant", message: { content: [{ type: "tool_use", id: "w1", name: "Write", input: { file_path: file, content: SCRIPT } }] } });
  mkdirSync(join(process.cwd(), "web"), { recursive: true });
  writeFileSync(file, SCRIPT);
  out({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "w1", content: "File created successfully at: web/serve.sh" }] } });
  const wait = setInterval(() => {
    if (!existsSync(join(process.cwd(), ".vibegraph", "fake-builder-go"))) return;
    clearInterval(wait);
    out({ type: "result", subtype: "success", is_error: false, num_turns: 2, duration_ms: 1000, total_cost_usd: 0, result: "Wrote web/serve.sh." });
  }, 200);
}

out({ type: "system", subtype: "init", session_id: "fake-builder" });
if (!process.argv.includes("--input-format")) build();
else {
  let turn = 0;
  const rl = createInterface({ input: process.stdin });
  rl.on("line", () => { if (turn++ === 0) build(); });
  rl.on("close", () => process.exit(0));
}

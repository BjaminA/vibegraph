/**
 * The OpenAI shim and its route, pinned against a FAKE OpenAI server (plain
 * node http, both `/responses` and `/chat/completions`) and a minimal
 * in-process MCP server (the real SDK, one `vibegraph_echo` tool). No real
 * model, no real key, no network.
 *
 * Proves:
 *   * the shim accepts the claude -p argv and prints the claude result JSON;
 *   * the RESPONSES wire is stateless (`store: false`), offers flat non-strict
 *     function tools under the prompts' names, answers a call by `call_id`,
 *     and replays every output item, reasoning included;
 *   * the CHAT wire nests tools under `function` and answers by `tool_call_id`;
 *   * the wire follows the endpoint unless `--openai-api` says otherwise;
 *   * the key comes from the environment as a Bearer header and is never an
 *     argument; api.openai.com without one is refused before any request;
 *   * sampling fields are sent only when asked for;
 *   * the report turn forbids tools; a busy service is retried; an API error
 *     exits 1 with the service's own message;
 *   * an "openai" tier resolves to the shim, is labelled by host, and a route
 *     with no model is no route.
 *
 * Boot: node --experimental-strip-types --no-warnings --test test/openai_shim.test.mjs
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { resolveClaudeBin, setModelTiers, setShimPath } from "../src/server/run/synth_args.ts";
import { DEFAULT_TIERS, sanitiseTiers, resolveTierRoute, routeLabel } from "../src/shared/model_tiers.ts";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { classifierTarget, spawnClassifier } from "../scripts/cli/classify.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SHIM = join(ROOT, "scripts", "vg_openai_shim.mjs");
const ECHO = "mcp__vibegraph__vibegraph_echo";

// ── a fake OpenAI: scripted behaviour per model name, both APIs ─────────
const seen = { responses: [], chats: [], auth: [], busy: 0 };
let fake, fakeUrl;

function responsesReply(body) {
  const input = body.input;
  const answered = input.find((i) => i.type === "function_call_output");
  const msg = (text) => ({ id: "msg_1", type: "message", status: "completed", role: "assistant", content: [{ type: "output_text", annotations: [], text }] });
  const usage = { input_tokens: 10, output_tokens: 5 };
  if (body.model === "tooly" && !answered) {
    return {
      status: "completed", usage,
      output: [
        { id: "rs_1", type: "reasoning", content: [], summary: [], encrypted_content: "opaque" },
        { id: "fc_1", type: "function_call", call_id: "call_abc", name: ECHO, arguments: '{"text":"ping"}' },
      ],
    };
  }
  if (body.model === "tooly") return { status: "completed", usage, output: [msg(`tool said: ${answered.output}`)] };
  if (body.model === "looper") {
    return body.tool_choice === "none"
      ? { status: "completed", usage, output: [msg("report: looped")] }
      : { status: "completed", usage, output: [{ id: "fc_n", type: "function_call", call_id: `call_${input.length}`, name: ECHO, arguments: '{"text":"again"}' }] };
  }
  if (body.model === "cut") return { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [] };
  return { status: "completed", usage, output: [msg(`plain answer to: ${input[0].content.slice(0, 20)}`)] };
}

function chatReply(body) {
  const answered = body.messages.find((m) => m.role === "tool");
  const usage = { prompt_tokens: 7, completion_tokens: 3 };
  if (body.model === "tooly" && !answered) {
    return { usage, choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "call_xyz", type: "function", function: { name: ECHO, arguments: '{"text":"pong"}' } }] } }] };
  }
  if (body.model === "tooly") return { usage, choices: [{ message: { role: "assistant", content: `chat tool said: ${answered.content}` } }] };
  return { usage, choices: [{ message: { role: "assistant", content: "chat plain" } }] };
}

before(async () => {
  fake = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const send = (status, o, headers = {}) => { res.writeHead(status, { "Content-Type": "application/json", ...headers }); res.end(JSON.stringify(o)); };
      const parsed = body ? JSON.parse(body) : {};
      seen.auth.push(req.headers.authorization ?? null);
      if (parsed.model === "refused") return send(400, { error: { message: "The model `refused` does not exist", type: "invalid_request_error", code: "model_not_found" } });
      if (parsed.model === "busy" && seen.busy++ === 0) return send(429, { error: { message: "slow down" } });
      if (req.url === "/v1/responses") { seen.responses.push(parsed); return send(200, responsesReply(parsed)); }
      if (req.url === "/v1/chat/completions") { seen.chats.push(parsed); return send(200, chatReply(parsed)); }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  fakeUrl = `http://127.0.0.1:${fake.address().port}/v1`;
});
after(() => fake?.close());

// ── a minimal MCP server with one tool, on the SDK's streamable transport ──
let mcpHttp, mcpCfg;
const echoed = [];
before(async () => {
  const sessions = new Map();
  mcpHttp = createServer(async (req, res) => {
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", async () => {
      const parsed = body ? JSON.parse(body) : null;
      const sid = req.headers["mcp-session-id"];
      let s = sid ? sessions.get(sid) : undefined;
      if (!s) {
        const server = new McpServer({ name: "fake-vibegraph", version: "0" });
        server.registerTool("vibegraph_echo", { description: "echo", inputSchema: { text: z.string() } }, async ({ text }) => {
          echoed.push(text);
          return { content: [{ type: "text", text: `echo:${text}` }] };
        });
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: () => `s${sessions.size + 1}`, onsessioninitialized: (id) => sessions.set(id, { transport, server }) });
        await server.connect(transport);
        s = { transport, server };
      }
      await s.transport.handleRequest(req, res, parsed);
    });
  });
  await new Promise((r) => mcpHttp.listen(0, "127.0.0.1", r));
  mcpCfg = JSON.stringify({ mcpServers: { vibegraph: { type: "http", url: `http://127.0.0.1:${mcpHttp.address().port}/mcp` } } });
});
after(() => mcpHttp?.close());

const NO_MCP = '{"mcpServers":{}}';
/** The environment a shim runs in: no key, no sampling, unless the test says so. */
function cleanEnv(extra) {
  const env = { ...process.env, VG_OPENAI_RETRY_MS: "5", ...extra };
  for (const k of ["OPENAI_API_KEY", "VG_OPENAI_KEY", "OPENAI_BASE_URL", "VG_OPENAI_TEMPERATURE", "VG_OPENAI_EFFORT", "VG_OPENAI_MAX_OUTPUT_TOKENS", "VG_OPENAI_TOOLS"]) {
    if (!(k in extra)) delete env[k];
  }
  return env;
}
function runShim(model, prompt, { api = "responses", mcp = NO_MCP, extra = [], env = {}, endpoint = fakeUrl } = {}) {
  const args = [
    SHIM, "--openai-endpoint", endpoint, "--openai-model", model, ...(api ? ["--openai-api", api] : []),
    "-p", "--output-format", "json", "--strict-mcp-config", "--mcp-config", mcp,
    "--dangerously-skip-permissions", "--disallowedTools", "Edit,Write,MultiEdit,NotebookEdit", ...extra, "--", prompt,
  ];
  return new Promise((resolve) => {
    execFile(process.execPath, args, { env: cleanEnv(env), timeout: 30_000 }, (err, stdout, stderr) => {
      resolve({ code: err ? (err.code ?? 1) : 0, stdout, stderr, argv: args });
    });
  });
}

test("the shim speaks the claude -p contract; the request is stateless, carries the key as a header and no sampling field", async () => {
  const r = await runShim("plain", "hello there", { env: { OPENAI_API_KEY: "sk-test-123" } });
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.is_error, false);
  assert.match(out.result, /^plain answer to: hello there/);
  assert.match(out.session_id, /^openai-\d+$/);
  assert.equal(out.model, "plain");
  assert.deepEqual(out.usage, { input_tokens: 10, output_tokens: 5 });
  const req = seen.responses.at(-1);
  assert.equal(req.store, false, "OpenAI is asked not to keep the conversation");
  assert.equal(req.tools, undefined, "no MCP server → no tools offered");
  assert.equal("temperature" in req, false, "current reasoning models reject sampling fields");
  assert.equal("reasoning" in req, false);
  assert.equal(seen.auth.at(-1), "Bearer sk-test-123");
  assert.equal(r.argv.some((a) => a.includes("sk-test-123")), false, "the key is never an argument");
});

test("responses wire: a tool call round-trips through MCP by call_id, and every output item is replayed", async () => {
  const r = await runShim("tooly", "use the tool", { mcp: mcpCfg });
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.result, "tool said: echo:ping");
  assert.equal(out.turns, 2);
  assert.deepEqual(out.usage, { input_tokens: 20, output_tokens: 10 }, "usage is summed over the turns");
  assert.deepEqual(echoed.slice(-1), ["ping"]);
  const [first, second] = seen.responses.filter((q) => q.model === "tooly").slice(-2);
  assert.deepEqual(Object.keys(first.tools[0]).sort(), ["description", "name", "parameters", "strict", "type"], "flat: no nested function object");
  assert.equal(first.tools[0].name, ECHO, "the name the prompts use");
  assert.equal(first.tools[0].strict, false, "MCP schemas do not promise what strict mode needs");
  assert.deepEqual(second.input.map((i) => i.type ?? i.role), ["user", "reasoning", "function_call", "function_call_output"]);
  assert.equal(second.input[1].encrypted_content, "opaque", "the reasoning item goes back as it came");
  assert.deepEqual(second.input[3], { type: "function_call_output", call_id: "call_abc", output: "echo:ping" });
});

test("chat wire: tools nest under `function`, and a result answers its tool_call_id", async () => {
  const r = await runShim("tooly", "use the tool", { api: "chat", mcp: mcpCfg });
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.result, "chat tool said: echo:pong");
  assert.deepEqual(out.usage, { input_tokens: 14, output_tokens: 6 });
  const [first, second] = seen.chats.filter((q) => q.model === "tooly").slice(-2);
  assert.equal(first.tools[0].type, "function");
  assert.equal(first.tools[0].function.name, ECHO);
  assert.equal("store" in first, false);
  assert.equal(second.messages[1].tool_calls[0].id, "call_xyz", "the assistant's own call is replayed");
  assert.deepEqual(second.messages[2], { role: "tool", tool_call_id: "call_xyz", content: "echo:pong" });
});

test("the wire follows the endpoint: a server that is not OpenAI's gets chat, and needs no key", async () => {
  const before = seen.chats.length;
  const r = await runShim("plain", "hi", { api: null });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).result, "chat plain");
  assert.equal(seen.chats.length, before + 1);
  assert.equal(seen.auth.at(-1), null, "no key, no header");
});

test("api.openai.com without a key is refused before any request", async () => {
  const r = await runShim("plain", "hi", { api: null, endpoint: "https://api.openai.com/v1" });
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /vg_openai_shim: no API key: set OPENAI_API_KEY/);
});

test("effort, the output limit and temperature are sent only when the environment asks", async () => {
  const env = { VG_OPENAI_EFFORT: "low", VG_OPENAI_MAX_OUTPUT_TOKENS: "900", VG_OPENAI_TEMPERATURE: "0.3" };
  assert.equal((await runShim("plain", "hi", { env })).code, 0);
  const res = seen.responses.at(-1);
  assert.deepEqual([res.reasoning, res.max_output_tokens, res.temperature], [{ effort: "low" }, 900, 0.3]);
  assert.equal((await runShim("plain", "hi", { api: "chat", env })).code, 0);
  const chat = seen.chats.at(-1);
  assert.deepEqual([chat.reasoning_effort, chat.max_completion_tokens, chat.temperature], ["low", 900, 0.3]);
});

test("--max-turns bounds the loop, and the report turn forbids tools", async () => {
  const before = echoed.length;
  const r = await runShim("looper", "loop", { mcp: mcpCfg, extra: ["--max-turns", "3"] });
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.turns, 3);
  assert.equal(echoed.length - before, 2, "no tool runs on the report turn");
  assert.equal(out.result, "report: looped");
  const last = seen.responses.filter((q) => q.model === "looper").at(-1);
  assert.equal(last.tool_choice, "none");
  assert.match(last.input.at(-1).content, /TURN BUDGET SPENT/);
});

test("a busy service is tried again; an API error exits 1 with the service's own message; a cut-off answer is an error", async () => {
  seen.busy = 0;
  const busy = await runShim("busy", "hi");
  assert.equal(busy.code, 0, busy.stderr);
  assert.equal(seen.busy, 2, "one 429, then the answer");
  const refused = await runShim("refused", "hi");
  assert.notEqual(refused.code, 0);
  assert.match(refused.stderr, /model error: .*HTTP 400: The model `refused` does not exist/);
  assert.equal(refused.stdout, "", "no result JSON: callers read 'no result'");
  const cut = await runShim("cut", "hi");
  assert.notEqual(cut.code, 0);
  assert.match(cut.stderr, /cut short \(max_output_tokens\)/);
  const down = await runShim("plain", "hi", { endpoint: "http://127.0.0.1:9/v1" });
  assert.notEqual(down.code, 0);
  assert.match(down.stderr, /model error/);
});

test("an openai tier resolves to the shim beside the Ollama one, labelled by model and host; no model is no route", () => {
  setShimPath("/repo/scripts/vg_ollama_shim.mjs");
  const tiers = sanitiseTiers({
    routes: {
      thinking: { provider: "openai", model: "gpt-x" },
      worker: { provider: "openai", model: "local/coder", endpoint: "http://10.0.0.5:8000/v1/", api: "chat" },
      routine: { provider: "openai", endpoint: "https://api.openai.com/v1" },
    },
  });
  assert.equal(tiers.routes.routine, undefined, "a route that names no model is dropped: the tier stays on Claude");
  assert.equal(sanitiseTiers({ routes: { worker: { provider: "openai", model: "m", api: "soap" } } }).routes.worker.api, undefined);
  assert.equal(sanitiseTiers({ routes: { worker: { provider: "openai", model: "m; rm -rf" } } }).routes.worker, undefined);
  assert.equal("key" in sanitiseTiers({ routes: { worker: { provider: "openai", model: "m", key: "sk-x" } } }).routes.worker, false, "a key in the file is not carried");
  setModelTiers(tiers);
  try {
    const t = resolveClaudeBin("thinking");
    assert.equal(t.cmd, process.execPath);
    assert.deepEqual(t.args, ["/repo/scripts/vg_openai_shim.mjs", "--openai-endpoint", "https://api.openai.com/v1", "--openai-model", "gpt-x"]);
    assert.equal(t.provider, "openai");
    assert.equal(t.label, "openai:gpt-x");
    assert.equal(t.env, undefined, "the route adds nothing to the environment: the shim reads the key it inherits");
    const w = resolveClaudeBin("worker");
    assert.deepEqual(w.args.slice(1), ["--openai-endpoint", "http://10.0.0.5:8000/v1", "--openai-model", "local/coder", "--openai-api", "chat"]);
    assert.equal(w.label, "openai:local/coder@10.0.0.5:8000", "another server is named by host, never by URL");
    assert.equal(w.timeoutMs, 1_800_000);
    assert.equal(routeLabel(resolveTierRoute("routine", tiers)).startsWith("claude:"), true);
  } finally {
    setModelTiers(DEFAULT_TIERS);
  }
});

test("a command's draft follows the project's route, and a prompt too long for an argument arrives on stdin", async () => {
  const dir = mkdtempSync(join(tmpdir(), "vg-route-"));
  assert.equal(classifierTarget({}, dir).routed, undefined, "no models.json: which Claude runs is unchanged");
  mkdirSync(join(dir, ".vibegraph"));
  writeFileSync(join(dir, ".vibegraph", "models.json"), JSON.stringify({ routes: { thinking: { provider: "openai", model: "plain", endpoint: fakeUrl } } }));
  const target = classifierTarget({}, dir);
  assert.equal(target.cmd, process.execPath);
  assert.equal(target.args[0], SHIM);
  assert.equal(target.label, `openai:plain@${new URL(fakeUrl).host}`);
  const env = cleanEnv({});
  for (const k of ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CODEX_THREAD_ID"]) delete env[k];
  // spawnClassifier blocks its process, and the fake service lives in this
  // one: run it in a child, as a command does
  const script = `import { spawnClassifier } from ${JSON.stringify(new URL("../scripts/cli/classify.mjs", import.meta.url).href)};
    const r = spawnClassifier({ prompt: "x".repeat(30000), model: "claude-opus-5", cwd: ${JSON.stringify(dir)}, timeoutMs: 20000 });
    process.stdout.write(JSON.stringify(r));`;
  const before = seen.chats.length;
  const out = await new Promise((done) => execFile(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", script], { env, timeout: 40_000 }, (err, stdout, stderr) => done({ stdout, stderr })));
  const r = JSON.parse(out.stdout || "{}");
  assert.equal(r.ok, true, r.error ?? out.stderr);
  assert.equal(r.text, "chat plain");
  assert.equal(r.model, target.label, "the record names the route, not a Claude model that did not run");
  assert.equal(seen.chats.length, before + 1);
  assert.equal(seen.chats.at(-1).messages[0].content.length, 30_000, "the whole prompt arrived: past 24 KB it leaves the argument list for stdin");
  assert.equal(seen.chats.at(-1).model, "plain", "`--model` is Claude's: the service is sent the route's own");
  // a Claude route in the file changes nothing
  writeFileSync(join(dir, ".vibegraph", "models.json"), JSON.stringify({ thinking: "claude-opus-5" }));
  assert.equal(classifierTarget({}, dir).routed, undefined);
});

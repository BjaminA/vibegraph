#!/usr/bin/env node
/**
 * The OpenAI shim: an OpenAI model behind the `claude -p` contract.
 *
 * The contract, the MCP tool bridge and the turn loop are scripts/shim/core.mjs;
 * this file is OpenAI's two WIRES and its own flags.
 *
 *   --openai-model NAME        required (prefix arg from the resolver)
 *   --openai-endpoint URL      default https://api.openai.com/v1
 *   --openai-api responses|chat
 *
 * TWO WIRES, because they are two different services in practice:
 *   responses  POST <endpoint>/responses. OpenAI's own API. Its newest models
 *              call tools ONLY through it, so it is the default for
 *              api.openai.com.
 *   chat       POST <endpoint>/chat/completions. What every "OpenAI-compatible"
 *              server speaks (Azure, OpenRouter, vLLM, LM Studio), so it is
 *              the default for any other endpoint.
 *
 * STATELESS: the responses wire sends `store: false` and replays every
 * output item (reasoning items included) itself, so OpenAI keeps no copy of
 * the conversation beyond the request.
 *
 * THE KEY IS NEVER AN ARGUMENT and never in models.json: it is read from the
 * environment (VG_OPENAI_KEY, else OPENAI_API_KEY). api.openai.com without
 * one is refused before any request; another endpoint may need none.
 *
 * Env: VG_OPENAI_EFFORT (reasoning effort, passed as the service spells it),
 *      VG_OPENAI_MAX_OUTPUT_TOKENS, VG_OPENAI_TEMPERATURE (NOT sent unless
 *      set: current reasoning models reject sampling fields),
 *      VG_OPENAI_TOOLS (comma-separated bare tool names to offer; default
 *      all), VG_OPENAI_TRACE=1 (one stderr line per turn / tool call).
 */

import { runShim } from "./shim/core.mjs";

const DEFAULT_ENDPOINT = "https://api.openai.com/v1";
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const RETRY_WAITS_MS = [2000, 6000];

/** One JSON POST. A busy or failing service is tried again twice (waiting
 *  what `Retry-After` asks, at most 30 s); anything else is the error. */
async function post(url, key, body) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    const text = await res.text().catch(() => "");
    if (RETRY_STATUS.has(res.status) && attempt < RETRY_WAITS_MS.length) {
      const asked = Number(res.headers.get("retry-after"));
      const wait = Number.isFinite(asked) && asked > 0 ? Math.min(asked * 1000, 30_000) : RETRY_WAITS_MS[attempt];
      await new Promise((r) => setTimeout(r, Number(process.env.VG_OPENAI_RETRY_MS ?? wait)));
      continue;
    }
    let message = text.slice(0, 300);
    try { message = JSON.parse(text)?.error?.message ?? message; } catch { /* not JSON: the text is the reason */ }
    throw new Error(`${url} → HTTP ${res.status}: ${message}`);
  }
}

function counter() {
  const used = { input_tokens: 0, output_tokens: 0 };
  return {
    add(inTok, outTok) { used.input_tokens += Number(inTok) || 0; used.output_tokens += Number(outTok) || 0; },
    usage: () => (used.input_tokens || used.output_tokens ? used : null),
  };
}

/** A result for a call the model only WROTE has no call id to answer, so it
 *  goes back as what it is: text the model reads next. */
const writtenResult = (call, text) => `Result of ${call.name}:\n${text}`;

function responsesWire({ endpoint, model, key, opts }) {
  const input = [];
  const count = counter();
  return {
    user(text) { input.push({ role: "user", content: text }); },
    async send(tools, { final }) {
      const data = await post(`${endpoint}/responses`, key, {
        model, input, store: false,
        // `strict: false` on purpose: strict mode needs every property
        // required and no extra ones, which MCP tool schemas do not promise.
        ...(tools.length ? { tools: tools.map((t) => ({ type: "function", ...t, strict: false })) } : {}),
        ...(tools.length && final ? { tool_choice: "none" } : {}),
        ...(opts.effort ? { reasoning: { effort: opts.effort } } : {}),
        ...(opts.maxOutput ? { max_output_tokens: opts.maxOutput } : {}),
        ...(opts.temperature !== null ? { temperature: opts.temperature } : {}),
      });
      if (data.error) throw new Error(String(data.error.message ?? data.error));
      const output = Array.isArray(data.output) ? data.output : [];
      // Every item goes back in order, reasoning included: that is how a
      // stateless conversation keeps the model's own working between turns.
      input.push(...output);
      count.add(data.usage?.input_tokens, data.usage?.output_tokens);
      const text = output.filter((o) => o.type === "message")
        .flatMap((o) => (Array.isArray(o.content) ? o.content : []))
        .filter((c) => c.type === "output_text" && typeof c.text === "string").map((c) => c.text).join("");
      const calls = output.filter((o) => o.type === "function_call").map((o) => ({ id: o.call_id, name: o.name ?? "", args: o.arguments ?? "{}" }));
      if (data.status === "incomplete" && !text && !calls.length) {
        throw new Error(`the response was cut short (${data.incomplete_details?.reason ?? "no reason given"}) before any answer`);
      }
      return { text, calls };
    },
    result(call, text) {
      if (call.id) input.push({ type: "function_call_output", call_id: call.id, output: text });
      else input.push({ role: "user", content: writtenResult(call, text) });
    },
    usage: count.usage,
  };
}

function chatWire({ endpoint, model, key, opts }) {
  const messages = [];
  const count = counter();
  return {
    user(text) { messages.push({ role: "user", content: text }); },
    async send(tools, { final }) {
      const data = await post(`${endpoint}/chat/completions`, key, {
        model, messages,
        ...(tools.length ? { tools: tools.map((t) => ({ type: "function", function: t })) } : {}),
        ...(tools.length && final ? { tool_choice: "none" } : {}),
        ...(opts.effort ? { reasoning_effort: opts.effort } : {}),
        ...(opts.maxOutput ? { max_completion_tokens: opts.maxOutput } : {}),
        ...(opts.temperature !== null ? { temperature: opts.temperature } : {}),
      });
      if (data.error) throw new Error(String(data.error.message ?? data.error));
      const msg = data.choices?.[0]?.message;
      if (!msg) throw new Error("the reply carried no message");
      messages.push(msg);
      count.add(data.usage?.prompt_tokens, data.usage?.completion_tokens);
      return {
        text: typeof msg.content === "string" ? msg.content : "",
        calls: (Array.isArray(msg.tool_calls) ? msg.tool_calls : []).map((c) => ({ id: c.id, name: c?.function?.name ?? "", args: c?.function?.arguments ?? "{}" })),
      };
    },
    result(call, text) {
      if (call.id) messages.push({ role: "tool", tool_call_id: call.id, content: text });
      else messages.push({ role: "user", content: writtenResult(call, text) });
    },
    usage: count.usage,
  };
}

const WIRES = { responses: responsesWire, chat: chatWire };

function isOpenAiHost(endpoint) {
  try { return /(^|\.)openai\.com$/i.test(new URL(endpoint).hostname); } catch { return false; }
}

runShim({
  name: "vg_openai_shim",
  valued: ["--openai-endpoint", "--openai-model", "--openai-api"],
  open({ flags, fail }) {
    const endpoint = String(flags["--openai-endpoint"] ?? process.env.OPENAI_BASE_URL ?? DEFAULT_ENDPOINT).replace(/\/+$/, "");
    const model = String(flags["--openai-model"] ?? "");
    if (!model) fail("--openai-model is required");
    const own = isOpenAiHost(endpoint);
    const api = String(flags["--openai-api"] ?? (own ? "responses" : "chat"));
    if (!WIRES[api]) fail(`--openai-api must be one of ${Object.keys(WIRES).join(", ")}; got ${api}`);
    const key = (process.env.VG_OPENAI_KEY ?? process.env.OPENAI_API_KEY ?? "").trim();
    if (own && !key) fail("no API key: set OPENAI_API_KEY (or VG_OPENAI_KEY) in the environment VibeGraph runs in");
    const temperature = process.env.VG_OPENAI_TEMPERATURE;
    return {
      model, session: "openai",
      allow: (process.env.VG_OPENAI_TOOLS ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      trace: process.env.VG_OPENAI_TRACE === "1",
      wire: WIRES[api]({
        endpoint, model, key,
        opts: {
          effort: process.env.VG_OPENAI_EFFORT?.trim() || null,
          maxOutput: Number(process.env.VG_OPENAI_MAX_OUTPUT_TOKENS) || null,
          temperature: temperature !== undefined && temperature !== "" && Number.isFinite(Number(temperature)) ? Number(temperature) : null,
        },
      }),
    };
  },
});

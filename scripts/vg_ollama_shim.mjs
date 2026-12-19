#!/usr/bin/env node
/**
 * M-PROVIDER — the Ollama shim: a local model behind the `claude -p` contract.
 *
 * The contract, the MCP tool bridge and the turn loop are scripts/shim/core.mjs;
 * this file is Ollama's WIRE (`/api/chat`) and its own flags.
 *
 *   --ollama-endpoint URL --ollama-model NAME   (prefix args from the resolver)
 *
 * Tools are offered to the model under the SAME names the prompts use
 * (`mcp__vibegraph__<tool>`); tool results ride back as `role: "tool"`
 * messages.
 *
 * Env: VG_OLLAMA_NUM_CTX (default 16384), VG_OLLAMA_TEMPERATURE (0.2),
 *      VG_OLLAMA_TOOLS (comma-separated bare tool names to offer — a small
 *      model copes better with five tools than twenty-five; default: all),
 *      VG_OLLAMA_TRACE=1 (one stderr line per turn / tool call, so a run's
 *      worker behaviour can be read back; the server keeps stdout only).
 */

import { runShim } from "./shim/core.mjs";

function ollamaWire({ endpoint, model, numCtx, temperature }) {
  const messages = [];
  return {
    user(text) { messages.push({ role: "user", content: text }); },
    async send(tools) {
      const res = await fetch(`${endpoint}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model, messages, stream: false,
          ...(tools.length ? { tools: tools.map((t) => ({ type: "function", function: t })) } : {}),
          options: { num_ctx: numCtx, temperature },
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`${endpoint}/api/chat → HTTP ${res.status}: ${body.slice(0, 300)}`);
      }
      const data = await res.json();
      if (data.error) throw new Error(String(data.error));
      const msg = data.message ?? { role: "assistant", content: "" };
      messages.push(msg);
      return {
        text: msg.content,
        calls: (Array.isArray(msg.tool_calls) ? msg.tool_calls : []).map((c) => ({ name: c?.function?.name ?? "", args: c?.function?.arguments ?? {} })),
      };
    },
    result(call, text) { messages.push({ role: "tool", content: text, tool_name: call.name ?? "" }); },
  };
}

runShim({
  name: "vg_ollama_shim",
  valued: ["--ollama-endpoint", "--ollama-model"],
  open({ flags, fail }) {
    const endpoint = String(flags["--ollama-endpoint"] ?? process.env.OLLAMA_HOST ?? "http://localhost:11434").replace(/\/+$/, "");
    const model = String(flags["--ollama-model"] ?? "");
    if (!model) fail("--ollama-model is required");
    return {
      model, session: "ollama",
      allow: (process.env.VG_OLLAMA_TOOLS ?? "").split(",").map((x) => x.trim()).filter(Boolean),
      trace: process.env.VG_OLLAMA_TRACE === "1",
      wire: ollamaWire({
        endpoint, model,
        numCtx: Number(process.env.VG_OLLAMA_NUM_CTX ?? 16384) || 16384,
        temperature: Number(process.env.VG_OLLAMA_TEMPERATURE ?? 0.2),
      }),
    };
  },
});

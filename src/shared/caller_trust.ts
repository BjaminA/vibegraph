// WHO CALLS IT, AND WHETHER ITS ARGUMENTS CAN BE TRUSTED (2026-10-23, from a
// field review of an MCP server: the untrusted-input pass took its sources
// from a fixed list of framework patterns, so the arguments of a tool a
// language model calls, the clearest SQL-text source in that codebase, were
// never a source).
//
// One table. Each row names a kind of entry point or callback registration,
// WHO sends the values it receives, whether that caller is trusted, and which
// parameters carry the caller's input. The untrusted-input pass
// (src/server/dataflow.ts) takes its sources from here, so a new kind of
// entry point is a row, not a new analysis. Rows are evidence-gated: a
// callback row needs the module it names to be imported in the file.
//
// A model is an untrusted caller: its output can be steered by any text it
// has read (prompt injection), so a tool's arguments are as untrusted as a
// request body. A command line is the operator's, unless something
// untrusted launches the program: said as `operator`, not as trusted.

export type CallerTrust = "untrusted" | "operator" | "trusted";

interface RowBase {
  id: string;
  /** who sends the values, as a phrase: "a language model" */
  caller: string;
  trust: CallerTrust;
  /** why the caller is or is not trusted, one line */
  why: string;
  /** what a value it sends is called in a report: "tool input" */
  input: string;
  /** which parameters carry the caller's input: every one, or the first n */
  params: "all" | number;
  /** parameter names that are the framework's own, never the caller's */
  notInput?: string[];
  /** where the row's convention is documented */
  source: string;
}

/** An entry point discovery found: matched on its kind, framework and metadata. */
export interface EntryRow extends RowBase {
  on: "entry";
  kind?: string[];
  /** null matches an entry point whose framework is not known */
  framework?: Array<string | null>;
  metadata?: Record<string, string>;
}

/** A callback registered by a call (JS/TS): `socket.on("message", (data) => …)`. */
export interface CallbackRow extends RowBase {
  on: "callback";
  /** a module the file must import (prefix match on the specifier); [] = a global */
  imports: string[];
  /** the registering call, matched on its callee text */
  callee: RegExp;
  /** the first argument's string literal must be one of these */
  event?: string[];
  /** ...or must not be one of these */
  eventNot?: string[];
  /** ...or must match this (a route's path) */
  firstArg?: RegExp;
  /** where the handler is: any function argument, or an argument object's key */
  handler: "argument" | { key: string[] };
}

/** A decorated function (Python): `@mcp.tool()`. */
export interface DecoratorRow extends RowBase {
  on: "decorator";
  imports: string[];
  decorator: RegExp;
}

export type CallerRow = EntryRow | CallbackRow | DecoratorRow;

const MODEL = { caller: "a language model", trust: "untrusted" as const, why: "a model writes the arguments, and any text it has read can steer them (prompt injection)", input: "tool input" };
const NETWORK = { caller: "a network client", trust: "untrusted" as const, why: "anyone who can reach the listener chooses the request", input: "request parameter" };
const QUEUE = { trust: "untrusted" as const, why: "the message was written by whoever can publish to it, not by this code", input: "message" };
const HTTP_FRAMEWORK_OWN = ["res", "response", "reply", "next", "h", "_"];

export const CALLER_ROWS: CallerRow[] = [
  // ── entry points (discover_jsts.mjs, discover_entry_points.py) ──
  { id: "mcp-tool", on: "entry", framework: ["mcp"], ...MODEL, params: 1,
    source: "modelcontextprotocol.io/specification (tools/call: the client's model chooses the arguments); the handler's second parameter is the SDK's request context" },
  { id: "worker-fetch", on: "entry", framework: ["worker"], metadata: { handler: "fetch" }, ...NETWORK, params: 1,
    source: "developers.cloudflare.com/workers/runtime-apis/handlers/fetch (env and ctx are the runtime's bindings)" },
  { id: "worker-queue", on: "entry", framework: ["worker"], metadata: { handler: "queue" }, ...QUEUE, caller: "whoever can publish to the queue", params: 1,
    source: "developers.cloudflare.com/queues/configuration/javascript-apis" },
  { id: "worker-email", on: "entry", framework: ["worker"], metadata: { handler: "email" }, caller: "an email sender", trust: "untrusted", why: "anyone can send an email to the address", input: "message", params: 1,
    source: "developers.cloudflare.com/email-routing/email-workers/runtime-api" },
  { id: "worker-scheduled", on: "entry", framework: ["worker"], metadata: { handler: "scheduled" }, caller: "the platform's scheduler", trust: "trusted", why: "a cron trigger sends only its own schedule", input: "event", params: 0,
    source: "developers.cloudflare.com/workers/runtime-apis/handlers/scheduled" },
  { id: "http-route", on: "entry", kind: ["route"], ...NETWORK, params: "all", notInput: HTTP_FRAMEWORK_OWN,
    source: "a route handler receives the request (express, fastify, Next.js App Router, Flask, FastAPI)" },
  { id: "cli-command", on: "entry", kind: ["cli"], framework: ["click", "typer"], caller: "whoever runs the command", trust: "operator", why: "the person who runs it, or a program that launches it with arguments it was given", input: "command-line option", params: "all", notInput: ["ctx"],
    source: "click.palletsprojects.com and typer.tiangolo.com: options become the function's parameters" },

  // ── callbacks registered by a call (JS/TS; the IR's callbackParams / callbackOf) ──
  { id: "http-inline-route", on: "callback", imports: ["express", "fastify", "koa", "@koa/router", "hono", "restify"], callee: /^[\w$.]+\.(get|post|put|patch|delete|all|options|head)$/, firstArg: /^\//, handler: "argument", ...NETWORK, params: "all", notInput: HTTP_FRAMEWORK_OWN,
    source: "expressjs.com/en/guide/routing.html (and fastify, koa, hono): an inline handler receives the request" },
  { id: "http-middleware", on: "callback", imports: ["express", "fastify", "koa", "hono", "restify"], callee: /^[\w$.]+\.use$/, handler: "argument", ...NETWORK, params: "all", notInput: HTTP_FRAMEWORK_OWN,
    source: "expressjs.com/en/guide/using-middleware.html: middleware receives every request it is mounted on" },
  { id: "node-http-server", on: "callback", imports: ["http", "node:http", "https", "node:https", "http2", "node:http2"], callee: /(^|\.)createServer$/, handler: "argument", ...NETWORK, params: 1,
    source: "nodejs.org/api/http.html#httpcreateserveroptions-requestlistener" },
  { id: "node-http-request-event", on: "callback", imports: ["http", "node:http", "https", "node:https"], callee: /\.on$/, event: ["request"], handler: "argument", ...NETWORK, params: 1,
    source: "nodejs.org/api/http.html#event-request" },
  { id: "websocket-message", on: "callback", imports: ["ws"], callee: /\.(on|once|addEventListener)$/, event: ["message"], handler: "argument", caller: "a WebSocket peer", trust: "untrusted", why: "anyone who can open the socket writes its messages", input: "message", params: 1,
    source: "github.com/websockets/ws (the 'message' event)" },
  { id: "socketio-event", on: "callback", imports: ["socket.io"], callee: /\.(on|once)$/, eventNot: ["connection", "connect", "disconnect", "disconnecting", "error", "connect_error"], handler: "argument", caller: "a Socket.IO client", trust: "untrusted", why: "the client chooses every event's payload", input: "event payload", params: "all", notInput: ["callback", "ack", "cb"],
    source: "socket.io/docs/v4/listening-to-events" },
  { id: "window-message", on: "callback", imports: [], callee: /^(window|self|globalThis)\.addEventListener$/, event: ["message"], handler: "argument", caller: "another page or frame (postMessage)", trust: "untrusted", why: "any origin can post a message unless the handler checks event.origin", input: "message", params: 1,
    source: "developer.mozilla.org/en-US/docs/Web/API/Window/message_event" },
  { id: "slack-bolt", on: "callback", imports: ["@slack/bolt"], callee: /\.(message|command|event|action|shortcut|view|options)$/, handler: "argument", caller: "a Slack user", trust: "untrusted", why: "anyone in the workspace writes the message or command text", input: "event payload", params: "all", notInput: ["say", "ack", "respond", "client", "next", "logger", "context"],
    source: "slack.dev/bolt-js/concepts/message-listening" },
  { id: "discord-js", on: "callback", imports: ["discord.js"], callee: /\.(on|once)$/, event: ["messageCreate", "messageUpdate", "interactionCreate"], handler: "argument", caller: "a Discord user", trust: "untrusted", why: "anyone in the server writes the message", input: "message", params: 1,
    source: "discord.js.org (Client events)" },
  { id: "telegraf", on: "callback", imports: ["telegraf"], callee: /\.(on|command|hears|action|start|help)$/, handler: "argument", caller: "a Telegram user", trust: "untrusted", why: "anyone who can message the bot writes the update", input: "message", params: 1,
    source: "telegraf.js.org" },
  { id: "amqp-consume", on: "callback", imports: ["amqplib"], callee: /\.consume$/, handler: "argument", ...QUEUE, caller: "whoever can publish to the queue", params: 1,
    source: "amqp-node.github.io/amqplib/channel_api.html#channel_consume" },
  { id: "kafkajs-consumer", on: "callback", imports: ["kafkajs"], callee: /\.run$/, handler: { key: ["eachMessage", "eachBatch"] }, ...QUEUE, caller: "whoever can produce to the topic", params: 1,
    source: "kafka.js.org/docs/consuming" },
  { id: "sqs-consumer", on: "callback", imports: ["sqs-consumer"], callee: /(^|\.)create$/, handler: { key: ["handleMessage", "handleMessageBatch"] }, ...QUEUE, caller: "whoever can send to the queue", params: 1,
    source: "github.com/bbc/sqs-consumer" },
  { id: "bullmq-worker", on: "callback", imports: ["bullmq"], callee: /^Worker$/, handler: "argument", ...QUEUE, caller: "whoever can add jobs to the queue", input: "job", params: 1,
    source: "docs.bullmq.io/guide/workers" },
  { id: "ai-sdk-tool", on: "callback", imports: ["ai"], callee: /^tool$/, handler: { key: ["execute"] }, ...MODEL, params: 1,
    source: "ai-sdk.dev/docs/foundations/tools (execute receives the arguments the model generated)" },
  { id: "openai-agents-tool", on: "callback", imports: ["@openai/agents"], callee: /^tool$/, handler: { key: ["execute"] }, ...MODEL, params: 1,
    source: "openai.github.io/openai-agents-js/guides/tools" },
  { id: "langchain-tool", on: "callback", imports: ["@langchain/core", "langchain"], callee: /^(tool|DynamicTool|DynamicStructuredTool)$/, handler: "argument", ...MODEL, params: 1,
    source: "js.langchain.com/docs/how_to/custom_tools" },
  { id: "langchain-tool-func", on: "callback", imports: ["@langchain/core", "langchain"], callee: /^(DynamicTool|DynamicStructuredTool)$/, handler: { key: ["func"] }, ...MODEL, params: 1,
    source: "js.langchain.com/docs/how_to/custom_tools" },
  { id: "anthropic-tool-helper", on: "callback", imports: ["@anthropic-ai/sdk"], callee: /^(betaZodTool|betaTool)$/, handler: { key: ["run"] }, ...MODEL, params: 1,
    source: "github.com/anthropics/anthropic-sdk-typescript (tool helpers: run receives the model's input)" },

  // ── decorated functions (Python; function_def.decorators) ──
  { id: "py-mcp-tool", on: "decorator", imports: ["fastmcp", "mcp"], decorator: /\.(tool|resource|prompt)\s*(\(|$)/, ...MODEL, params: "all", notInput: ["ctx", "context", "self"],
    source: "gofastmcp.com/servers/tools; modelcontextprotocol.io python-sdk (FastMCP)" },
  { id: "py-langchain-tool", on: "decorator", imports: ["langchain_core", "langchain"], decorator: /^tool\b/, ...MODEL, params: "all",
    source: "python.langchain.com/docs/how_to/custom_tools" },
  { id: "py-openai-agents-tool", on: "decorator", imports: ["agents"], decorator: /^function_tool\b/, ...MODEL, params: "all", notInput: ["ctx", "context", "wrapper"],
    source: "openai.github.io/openai-agents-python/tools" },
  { id: "py-celery-task", on: "decorator", imports: ["celery"], decorator: /(^shared_task\b|\.task\b)/, ...QUEUE, caller: "whoever can send tasks to the broker", input: "task argument", params: "all", notInput: ["self"],
    source: "docs.celeryq.dev/en/stable/userguide/tasks.html" },
  { id: "py-slack-bolt", on: "decorator", imports: ["slack_bolt"], decorator: /\.(message|command|event|action|shortcut|view|options)\s*\(/, caller: "a Slack user", trust: "untrusted", why: "anyone in the workspace writes the message or command text", input: "event payload", params: "all", notInput: ["say", "ack", "respond", "client", "logger", "context", "next"],
    source: "slack.dev/bolt-python/concepts/message-listening" },
  { id: "py-discord", on: "decorator", imports: ["discord"], decorator: /\.(command|event|listen)\b/, caller: "a Discord user", trust: "untrusted", why: "anyone in the server writes the message", input: "message", params: "all", notInput: ["self"],
    source: "discordpy.readthedocs.io" },
];

/** A VALUE whose text says where it came from, wherever it is read: a request
 *  attribute, the command line, a model's function call. */
export interface ValueSource { re: RegExp; caller: string; trust: CallerTrust }
const COMMAND_LINE = { caller: "whoever runs the command", trust: "operator" as const };
const FUNCTION_CALL = { caller: "a language model (a function call it chose)", trust: "untrusted" as const };
// A model's REPLY carries whatever it was given to read (a page, a document,
// another user's message), so it is as untrusted as its function calls.
const MODEL_REPLY = { caller: "a language model (its reply)", trust: "untrusted" as const };
const REPLY_PATTERNS: ValueSource[] = [
  // chat completions (platform.openai.com/docs/api-reference/chat/object)
  { re: /\.choices\s*\[\s*\d+\s*\]\s*\.message\.content\b/, ...MODEL_REPLY },
  // responses API (platform.openai.com/docs/api-reference/responses/object)
  { re: /\.output_text\b/, ...MODEL_REPLY },
  // messages API (docs.claude.com/en/api/messages: content[].text)
  { re: /\.content\s*\[\s*\d+\s*\]\s*\.text\b/, ...MODEL_REPLY },
];
export const VALUE_SOURCES: Record<"python" | "jsts" | "bash" | "other", ValueSource[]> = {
  python: [
    { re: /\brequest\.(args|form|json|values|data|files|headers|cookies|get_json|query_params|path_params|body|GET|POST|FILES|stream)\b/, ...NETWORK },
    { re: /\bsys\.argv\b/, ...COMMAND_LINE },
    { re: /(?<![\w.])input\s*\(/, caller: "whoever types at the prompt", trust: "operator" },
    // argparse / optparse: the parsed command line (docs.python.org/3/library/argparse.html)
    { re: /\.parse_(known_)?args\s*\(/, ...COMMAND_LINE },
    // a chat-completions tool call's arguments (platform.openai.com/docs/guides/function-calling)
    { re: /\.function\.arguments\b/, ...FUNCTION_CALL },
    // a tool_use block's input (docs.claude.com: tool use, the `input` field)
    { re: /\btool_?use\w*\.input\b/i, ...FUNCTION_CALL },
    ...REPLY_PATTERNS,
  ],
  jsts: [
    { re: /\breq\.(body|query|params|headers|cookies|files|url)\b/, ...NETWORK },
    { re: /\brequest\.(json|formData|text|body|headers|nextUrl)\b/, ...NETWORK },
    { re: /\bsearchParams\b/, ...NETWORK },
    { re: /\bprocess\.argv\b/, ...COMMAND_LINE },
    { re: /\bctx\.(request|params|query)\b/, ...NETWORK },
    { re: /\.function\.arguments\b/, ...FUNCTION_CALL },
    { re: /\btool_?use\w*\.input\b/i, ...FUNCTION_CALL },
    ...REPLY_PATTERNS,
  ],
  bash: [{ re: /\$\{?[1-9@*](?![\w])/, ...COMMAND_LINE }],
  other: [],
};

/** The row for an entry point, most specific first; null when none applies. */
export function entryRow(e: { kind?: string; framework?: string | null; metadata?: Record<string, unknown> }, rows: readonly CallerRow[] = CALLER_ROWS): EntryRow | null {
  for (const r of rows) {
    if (r.on !== "entry") continue;
    if (r.kind && !r.kind.includes(String(e.kind ?? ""))) continue;
    if (r.framework && !r.framework.includes(e.framework ?? null)) continue;
    if (r.metadata && !Object.entries(r.metadata).every(([k, v]) => String(e.metadata?.[k] ?? "") === v)) continue;
    return r;
  }
  return null;
}

/** Does a file's import list carry the module a row needs? */
export function importsSatisfy(needed: readonly string[], imported: ReadonlySet<string>): boolean {
  if (!needed.length) return true;
  for (const m of imported) {
    const spec = m.replace(/^node:/, "");
    if (needed.some((n) => { const want = n.replace(/^node:/, ""); return spec === want || spec.startsWith(`${want}/`) || spec.startsWith(`${want}.`); })) return true;
  }
  return false;
}

/** The callback rows a registering call matches. */
export function callbackRowsFor(callee: string, firstArg: string | undefined, imported: ReadonlySet<string>, rows: readonly CallerRow[] = CALLER_ROWS): CallbackRow[] {
  const lit = firstArg ? /^\s*["'`]([^"'`]*)["'`]\s*$/.exec(firstArg)?.[1] : undefined;
  return rows.filter((r): r is CallbackRow => r.on === "callback"
    && r.callee.test(callee)
    && (!r.event || (lit !== undefined && r.event.includes(lit)))
    && (!r.eventNot || (lit !== undefined && !r.eventNot.includes(lit)))
    && (!r.firstArg || (lit !== undefined && r.firstArg.test(lit)))
    && importsSatisfy(r.imports, imported));
}

/** The decorator row a decorated function matches, or null. */
export function decoratorRowFor(decorators: readonly string[], imported: ReadonlySet<string>, rows: readonly CallerRow[] = CALLER_ROWS): DecoratorRow | null {
  for (const r of rows) {
    if (r.on !== "decorator" || !importsSatisfy(r.imports, imported)) continue;
    if (decorators.some((d) => r.decorator.test(d.trim().replace(/^@/, "")))) return r;
  }
  return null;
}

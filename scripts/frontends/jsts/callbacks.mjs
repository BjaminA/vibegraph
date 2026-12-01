// WHEN A CALLBACK RUNS (2026-10-30, a field review's §3.6: "an effect should
// flow to a caller only along a call edge, not along a reference passed as an
// argument"). An inline callback's body is flattened into the function that
// passes it (the builder's named limit), so `on(btn, "click", () => fetch())`
// read as a fetch made by the function that registers the handler. The
// builder now stamps each node minted in a callback body with the call that
// received it and whether that call runs it NOW (while the caller runs) or
// LATER (an event, a timer, a promise, a registration). Read by the callee's
// last name segment; anything this table does not name is "unknown" and is
// walked as before.
//
//   now    the array iteration methods, Array.from's map, String replace's
//          replacer, a Promise executor
//   later  event listeners, timers, promise reactions, observers, React
//          effects, route / tool / test registrations

const NOW = new Set([
  "map", "forEach", "filter", "reduce", "reduceRight", "some", "every", "find", "findIndex",
  "findLast", "findLastIndex", "flatMap", "sort", "toSorted", "from", "replace", "replaceAll", "Promise",
]);
const LATER = new Set([
  // events
  "addEventListener", "on", "once", "addListener", "prependListener", "prependOnceListener",
  "subscribe", "observe", "watch", "listen",
  "MutationObserver", "IntersectionObserver", "ResizeObserver", "PerformanceObserver",
  // timers and the event loop
  "setTimeout", "setInterval", "setImmediate", "requestAnimationFrame", "requestIdleCallback", "queueMicrotask", "nextTick",
  // promise reactions
  "then", "catch", "finally",
  // React effects and memoised handlers
  "useEffect", "useLayoutEffect", "useInsertionEffect", "useCallback",
  // registrations: a route, a tool, a test
  "get", "post", "put", "patch", "delete", "head", "options", "all", "use", "route", "handle",
  "registerTool", "registerPrompt", "registerResource",
  "test", "it", "describe", "beforeEach", "afterEach", "beforeAll", "afterAll", "bench",
]);

/** "now" | "later" | "unknown", from the callee text of the call that receives the callback. */
export function callbackRuns(callee) {
  const last = String(callee ?? "").replace(/<[^>]*>$/, "").split(/[.?!]+/).filter(Boolean).pop() ?? "";
  if (NOW.has(last)) return "now";
  if (LATER.has(last)) return "later";
  return "unknown";
}

// 2026-10-30: a callback handed to a PROJECT function no table names is decided
// by that function's own body. For each plain parameter it records what the
// body does with it (`paramRuns` on the function_def), and the extractor
// follows a callback's registering call to the function it resolves to:
//
//   now     the body calls it (`fn(x)`, `fn.call(…)`), outside a callback that
//           runs later
//   later   the body hands it to a call that runs it later (`setTimeout(fn)`,
//           `el.addEventListener(ev, fn)`), stores it (`list.push(fn)`,
//           `this.onclick = fn`), or calls it only inside such a callback
//   passes  the body hands it to another call the table does not name: that
//           call (and which argument) is the next hop
const STORES = /(?:^|\.)(?:push|unshift|add|set)$/;

export function paramRunsOf(fn, nodes, params) {
  // a parameter TypeScript types as something other than a function is no callback
  const typedOther = (p) => { const t = /^[^:=]*:\s*(.+)$/.exec(p)?.[1]; return !!t && !/=>|\bFunction\b|^\(|Callback|Handler|Listener/.test(t); };
  const names = params.map((p) => (typedOther(p) ? null : /^\s*([A-Za-z_$][\w$]*)\s*\??\s*(?:[:=]|$)/.exec(p)?.[1] ?? null));
  if (!names.some(Boolean)) return [];
  const inside = nodes.filter((x) => typeof x.id === "string" && x.id.startsWith(`${fn.id}/`));
  const later = (x) => (x.inCallback ?? []).some((c) => c.runs === "later");
  const out = [];
  names.forEach((name, index) => {
    if (!name) return;
    const called = inside.filter((x) => x.type === "call" && [name, `${name}.call`, `${name}.apply`].includes(x.funcName));
    if (called.some((x) => !later(x))) { out.push({ index, name, runs: "now" }); return; }
    const handed = inside.filter((x) => (x.type === "call" || x.type === "assignment") && (x.args ?? []).some((a) => typeof a === "string" && a.trim() === name));
    const callee = (x) => x.funcName ?? x.callTarget ?? "";
    const registrar = handed.find((x) => callbackRuns(callee(x)) === "later" || STORES.test(callee(x)));
    const stored = inside.find((x) => x.type === "assignment" && (x.name ?? "").includes(".") && (x.preview ?? "").trim() === name);
    if (registrar || stored || called.length) { out.push({ index, name, runs: "later", via: registrar ? callee(registrar).slice(0, 80) : stored ? `${stored.name} =` : "a callback that runs later" }); return; }
    // onward only to a bare function name (a project helper), never a method (`JSON.stringify(input)`)
    const onward = handed.find((x) => x.type === "call" && callbackRuns(callee(x)) === "unknown" && /^[A-Za-z_$][\w$]*$/.test(callee(x)));
    if (onward) out.push({ index, name, passes: { call: onward.id, arg: (onward.args ?? []).findIndex((a) => typeof a === "string" && a.trim() === name) } });
  });
  return out;
}

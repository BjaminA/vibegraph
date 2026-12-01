// POST /vg-navigate (2026-10-26, /vibegraph-control): take every open viewer
// tab to a place (src/shared/go_target.ts). The CLI's `show` and the Claude
// Code pane call it; the MCP tool `vibegraph_show` reaches the same broadcast.
//
// The same door as /mcp (local_guard.ts): a browser page of another origin is
// refused, the body must be JSON and small, and the target is validated field
// by field. A thread or file the project does not have is a 404 naming the
// nearest ones, so a mistyped id is said rather than silently ignored. Moving
// the view decides nothing; it is a read.

import type * as http from "http";
import { jsonContentType, originAllowed, type GuardConfig } from "./local_guard.ts";
import { goHash, goWords, validateGoTarget, type GoTarget } from "../shared/go_target.ts";

export const NAVIGATE_PATH = "/vg-navigate";
const MAX_BODY = 4096;

export interface NavigateDeps {
  guard: () => GuardConfig;
  entryPointIds: () => string[];
  files: () => string[];
  /** send the target to the open tabs; how many were open */
  navigate: (t: GoTarget) => number;
  /** the address this server answers on */
  url: () => string;
}

/** The nearest names to a mistyped one: those containing it, else sharing its last part. */
export function nearest(want: string, have: string[], n = 5): string[] {
  const w = want.toLowerCase();
  const tail = w.split(/[:/.]/).filter(Boolean).pop() ?? w;
  const by = (f: (x: string) => boolean) => have.filter((x) => f(x.toLowerCase()));
  const hits = by((x) => x.includes(w));
  return (hits.length ? hits : by((x) => x.includes(tail))).slice(0, n);
}

/** Is the target somewhere this project has? */
export function targetKnown(t: GoTarget, deps: Pick<NavigateDeps, "entryPointIds" | "files">): { ok: true } | { ok: false; error: string; near: string[] } {
  if (t.go === "thread" && !deps.entryPointIds().includes(t.id)) return { ok: false, error: `no thread ${t.id}`, near: nearest(t.id, deps.entryPointIds()) };
  if (t.go === "file" && !deps.files().includes(t.path)) return { ok: false, error: `no file ${t.path}`, near: nearest(t.path, deps.files()) };
  return { ok: true };
}

/** Move the open tabs to `target`, or say why not: `{ status, body }`. */
export function navigateTo(raw: unknown, deps: NavigateDeps): { status: number; body: Record<string, unknown> } {
  const r = validateGoTarget(raw);
  if ("error" in r) return { status: 400, body: { error: r.error } };
  const k = targetKnown(r.target, deps);
  if (!k.ok) return { status: 404, body: { error: k.error, near: k.near } };
  const delivered = deps.navigate(r.target);
  return { status: 200, body: { target: r.target, words: goWords(r.target), delivered, deepLink: `${deps.url()}/${goHash(r.target)}` } };
}

/** True when the request was this route's (answered, whatever the outcome). */
export function handleNavigate(req: http.IncomingMessage, res: http.ServerResponse, deps: NavigateDeps): boolean {
  if ((req.url ?? "").split("?")[0] !== NAVIGATE_PATH) return false;
  const send = (status: number, body: Record<string, unknown>) => {
    if (res.headersSent) return;
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };
  if (req.method !== "POST") { send(405, { error: `POST a target to ${NAVIGATE_PATH}` }); return true; }
  if (!originAllowed(req.headers.origin, req.headers.host, deps.guard())) { send(403, { error: "VibeGraph's navigate route does not accept requests from other web pages" }); return true; }
  if (!jsonContentType(req.headers["content-type"])) { send(415, { error: `POST ${NAVIGATE_PATH} must be application/json` }); return true; }
  let body = "";
  let over = false;
  req.on("data", (chunk) => {
    if (over) return;
    body += chunk;
    if (body.length > MAX_BODY) { over = true; body = ""; }
  });
  req.on("end", () => {
    if (over) { send(413, { error: `a target is at most ${MAX_BODY} bytes` }); return; }
    let x: unknown;
    try { x = JSON.parse(body); } catch { send(400, { error: "the body is not JSON" }); return; }
    const t = x && typeof x === "object" && "target" in (x as object) ? (x as { target: unknown }).target : x;
    const r = navigateTo(t, deps);
    send(r.status, r.body);
  });
  return true;
}

// Shared by the tests: a fake fetch that records every call, a JSON answer,
// and a logger that says nothing. No test opens a socket.

import type { FetchLike } from "../src/http/client.ts";
import type { Logger } from "../src/log/logger.ts";

export interface Call {
  url: string;
  method: string;
  body: string | undefined;
  headers: Record<string, string>;
}

export function fakeFetch(answer: (call: Call) => Response | Promise<Response>): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = async (input, init = {}) => {
    const call: Call = {
      url: input,
      method: init.method ?? "GET",
      body: typeof init.body === "string" ? init.body : undefined,
      headers: (init.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    return answer(call);
  };
  return { fetch, calls };
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export const silent: Logger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

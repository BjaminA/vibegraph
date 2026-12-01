// The node:http adapter: parses the URL, calls the app, writes JSON.

import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { App } from "./app.ts";
import type { Config } from "./config.ts";
import type { Logger } from "./log/logger.ts";
import type { AppResponse } from "./routes/types.ts";

async function respond(app: App, req: IncomingMessage, res: ServerResponse, logger: Logger): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const query: Record<string, string> = {};
  for (const [key, value] of url.searchParams) query[key] = value;
  let result: AppResponse;
  try {
    result = await app.handle({ method: req.method ?? "GET", path: url.pathname, query });
  } catch (error) {
    logger.error("request failed", { path: url.pathname, error: String(error) });
    result = { status: 500, body: { error: "internal error" } };
  }
  const payload = JSON.stringify(result.body);
  res.writeHead(result.status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

export function startServer(app: App, config: Config, logger: Logger): Server {
  const server = createServer((req, res) => {
    void respond(app, req, res, logger);
  });
  server.listen(config.port, config.host, () => logger.info("listening", { host: config.host, port: config.port }));
  return server;
}

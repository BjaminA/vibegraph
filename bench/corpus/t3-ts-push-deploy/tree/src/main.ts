// Start-up: load the config, build the app, start the server. On SIGTERM or
// SIGINT stop accepting connections and exit once in-flight requests finish.

import { loadConfig } from "./config.ts";
import { buildApp } from "./app.ts";
import { createLogger } from "./log/logger.ts";
import { startServer } from "./server.ts";

const config = loadConfig();
const logger = createLogger(config.logLevel);
const app = buildApp(config, { logger });
const server = startServer(app, config, logger);

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    logger.info("shutting down", { signal });
    server.close(() => process.exit(0));
  });
}

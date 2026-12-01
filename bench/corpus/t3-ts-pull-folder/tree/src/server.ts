// Start: open the database, apply the migrations, serve the routes.

import { createServer, type Server } from "node:http";
import { pathToFileURL } from "node:url";
import { loadConfig, type Config } from "./config.ts";
import { openDatabase } from "./db/database.ts";
import { migrate } from "./db/migrate.ts";
import { createHandler } from "./http/routes.ts";

export async function start(config: Config = loadConfig()): Promise<Server> {
  const db = openDatabase();
  const applied = await migrate(db);
  const server = createServer(createHandler(db));
  await new Promise<void>((resolve) => server.listen(config.port, config.host, resolve));
  console.log(`accounts-service on http://${config.host}:${config.port} (${applied.length} migrations applied)`);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await start();
}

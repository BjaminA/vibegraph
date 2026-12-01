// The HTTP routes over the users module.

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Database } from "../db/database.ts";
import { UserError } from "../users/errors.ts";
import { createUser, getUser, listUsers } from "../users/repository.ts";
import type { NewUser } from "../users/user.ts";
import { BadRequest, readJson, sendJson } from "./json.ts";

const USER_PATH = /^\/users\/(\d+)$/;

const STATUS: Record<UserError["code"], number> = {
  "invalid-login": 400,
  "invalid-email": 400,
  "invalid-role": 400,
  "login-taken": 409,
  "not-found": 404,
};

async function route(db: Database, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/users" && req.method === "POST") {
    const body = (await readJson(req)) as Partial<NewUser> | null;
    if (!body || typeof body !== "object") throw new BadRequest("expected an object");
    return sendJson(res, 201, createUser(db, body as NewUser));
  }
  if (url.pathname === "/users" && req.method === "GET") {
    return sendJson(res, 200, listUsers(db));
  }
  const m = USER_PATH.exec(url.pathname);
  if (m && req.method === "GET") {
    const user = getUser(db, Number(m[1]));
    return user ? sendJson(res, 200, user) : sendJson(res, 404, { error: "no such user" });
  }
  sendJson(res, 404, { error: "not found" });
}

export function createHandler(db: Database) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    route(db, req, res).catch((e: unknown) => {
      if (e instanceof UserError) return sendJson(res, STATUS[e.code], { error: e.message, code: e.code });
      if (e instanceof BadRequest) return sendJson(res, 400, { error: e.message });
      console.error(e);
      sendJson(res, 500, { error: "internal error" });
    });
  };
}

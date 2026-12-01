// The first message on every connection (2026-10-23, a field report: a tab
// left open on one project, its server stopped and another started on the same
// port for a different codebase, reconnected and kept the first project's Brief).
// A page's state belongs to the project it was loaded for, so the page compares
// this with the hello it first heard (src/webview/types.ts): another project
// reloads it; the same one is a reconnect, and each panel asks again.

import { randomUUID } from "node:crypto";
import path from "node:path";

const INSTANCE = randomUUID();

export interface ServerHello { instance: string; project: string }

export function serverHello(project: string): { type: "server-hello"; payload: ServerHello } {
  return { type: "server-hello", payload: { instance: INSTANCE, project: path.resolve(project) } };
}

// What a route handler sees and answers. Handlers never touch node:http;
// src/server.ts adapts these to it.

export interface AppRequest {
  method: string;
  path: string;
  query: Record<string, string>;
}

export interface AppResponse {
  status: number;
  body: unknown;
}

export type Handler = (req: AppRequest, params: Record<string, string>) => Promise<AppResponse>;

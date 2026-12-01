// HttpClient: every outbound call goes through it, so retries, headers and
// logging live in one place. JSON in, JSON out.

import { HttpError, UpstreamUnavailableError } from "./errors.ts";
import { withRetry } from "./retry.ts";
import { silentLogger } from "../log/logger.ts";
import type { Logger } from "../log/logger.ts";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type Query = Record<string, string | number | boolean | undefined>;

export interface HttpClientOptions {
  baseUrl: string;
  /** Retries after the first try. */
  retries?: number;
  backoffMs?: number;
  userAgent?: string;
  fetchImpl?: FetchLike;
  logger?: Logger;
}

export class HttpClient {
  readonly baseUrl: string;
  private readonly retries: number;
  private readonly backoffMs: number;
  private readonly userAgent: string;
  private readonly fetchImpl: FetchLike;
  private readonly logger: Logger;

  constructor(options: HttpClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.retries = options.retries ?? 0;
    this.backoffMs = options.backoffMs ?? 100;
    this.userAgent = options.userAgent ?? "catalogue-api";
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.logger = options.logger ?? silentLogger;
  }

  url(path: string, query: Query = {}): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    const search = params.toString();
    return `${this.baseUrl}${path.startsWith("/") ? path : `/${path}`}${search ? `?${search}` : ""}`;
  }

  async getJson<T>(path: string, query?: Query): Promise<T> {
    const res = await this.request("GET", this.url(path, query));
    return (await res.json()) as T;
  }

  async postJson<T>(path: string, body: unknown): Promise<T> {
    const res = await this.request("POST", this.url(path), JSON.stringify(body));
    return (await res.json()) as T;
  }

  private request(method: string, url: string, body?: string): Promise<Response> {
    return withRetry(() => this.send(method, url, body), {
      attempts: this.retries,
      backoffMs: this.backoffMs,
      shouldRetry: (error) =>
        error instanceof UpstreamUnavailableError || (error instanceof HttpError && error.retryable),
      onRetry: (error, attempt) =>
        this.logger.warn("retrying upstream call", { method, url, attempt, error: String(error) }),
    });
  }

  private async send(method: string, url: string, body?: string): Promise<Response> {
    const headers: Record<string, string> = { accept: "application/json", "user-agent": this.userAgent };
    if (body !== undefined) headers["content-type"] = "application/json";
    let res: Response;
    try {
      res = await this.fetchImpl(url, { method, headers, body });
    } catch (error) {
      throw new UpstreamUnavailableError(url, error);
    }
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 200);
      throw new HttpError(res.status, url, detail);
    }
    return res;
  }
}

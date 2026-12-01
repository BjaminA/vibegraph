// What an upstream call can fail with. Both errors keep the failing URL, so a
// log line can say which upstream failed.

export class HttpError extends Error {
  readonly status: number;
  readonly url: string;

  constructor(status: number, url: string, detail = "") {
    super(`upstream ${url} answered ${status}${detail ? `: ${detail}` : ""}`);
    this.name = "HttpError";
    this.status = status;
    this.url = url;
  }

  /** A 429 or a 5xx may succeed on a later try; any other 4xx will not. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

export class UpstreamUnavailableError extends Error {
  readonly url: string;

  constructor(url: string, cause: unknown) {
    super(`upstream ${url} could not be reached`, { cause });
    this.name = "UpstreamUnavailableError";
    this.url = url;
  }
}

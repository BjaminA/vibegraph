// Page and size from a query string. Pages start at 1; a size above the
// maximum is an error, never silently clamped.

export interface PageRequest {
  page: number;
  size: number;
}

export interface PageLimits {
  defaultSize: number;
  maxSize: number;
}

export class PaginationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaginationError";
  }
}

function positive(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new PaginationError(`${name} must be a positive integer`);
  return value;
}

export function parsePage(query: Record<string, string | undefined>, limits: PageLimits): PageRequest {
  const page = positive(query.page, 1, "page");
  const size = positive(query.size, limits.defaultSize, "size");
  if (size > limits.maxSize) throw new PaginationError(`size must be at most ${limits.maxSize}`);
  return { page, size };
}

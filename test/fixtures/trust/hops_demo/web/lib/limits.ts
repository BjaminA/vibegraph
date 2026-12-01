const seen = new Map<string, number>();

/** Throws when one address asks too often; says nothing about who it is. */
export async function rateLimit(req: Request): Promise<void> {
  const ip = req.headers.get("x-forwarded-for") ?? "unknown";
  const n = (seen.get(ip) ?? 0) + 1;
  seen.set(ip, n);
  if (n > 30) throw new Error("too many requests");
}

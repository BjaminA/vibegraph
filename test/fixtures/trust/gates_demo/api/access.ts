export function checkAccess(req: { headers: Record<string, string | undefined> }): boolean {
  return req.headers["x-key"] === process.env.FLUSH_KEY;
}

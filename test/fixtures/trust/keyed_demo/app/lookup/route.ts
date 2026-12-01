// A public cache keyed by the request, with no identity anywhere: nothing
// here belongs to one caller, so it is not a finding.
const cache = new Map<string, string>();

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const hit = cache.get(q);
  if (hit) return Response.json({ hit });
  const value = q.toUpperCase();
  cache.set(q, value);
  return Response.json({ value });
}

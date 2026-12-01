// The project's own gate: no table knows its name.
export interface Caller { ok: boolean; status: number; user?: string }

function fail(status: number, reason: string): Caller {
  return { ok: false, status, user: reason };
}

export async function identifyCaller(req: Request): Promise<Caller> {
  const token = req.headers.get("authorization");
  if (!token) return fail(401, "no-token");
  if (token !== process.env.API_TOKEN) return fail(403, "bad-token");
  return { ok: true, status: 200, user: token };
}

// Not a gate: a missing row is not a refusal of the caller.
export async function findRow(id: string | null): Promise<Caller> {
  if (!id) return { ok: false, status: 404 };
  return { ok: true, status: 200 };
}

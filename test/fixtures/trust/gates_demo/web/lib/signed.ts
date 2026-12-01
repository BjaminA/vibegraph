export async function requireSignedRequest(raw: string): Promise<{ ok: boolean; status: number }> {
  if (!raw.includes("signature")) return { ok: false, status: 401 };
  return { ok: true, status: 200 };
}

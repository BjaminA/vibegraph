export async function gateRequest(req: Request): Promise<{ ok: boolean; email: string }> {
  const email = req.headers.get("x-verified-email") ?? "";
  return { ok: email.length > 0, email };
}

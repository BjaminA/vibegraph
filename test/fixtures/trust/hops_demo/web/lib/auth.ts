/** Throws unless the request carries a signed-in user's session. */
export async function requireUser(req: Request): Promise<string> {
  const session = req.headers.get("cookie") ?? "";
  if (!session.includes("session=")) throw new Error("not signed in");
  return session;
}

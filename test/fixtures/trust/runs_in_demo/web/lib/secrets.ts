import "server-only";

export function signingKey(): string {
  return process.env.SIGNING_KEY ?? "";
}

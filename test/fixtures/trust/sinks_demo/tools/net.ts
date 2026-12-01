export function isPublicUrl(raw: string): boolean {
  const host = new URL(raw).hostname;
  return !/^(localhost|127\.|10\.|192\.168\.)/.test(host);
}

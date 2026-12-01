// The platform's client, as the server holds it.
export function client(): any {
  return (globalThis as any).platformClient;
}

// The platform's client, as the browser session holds it.
export function client(): any {
  return (globalThis as any).platformClient;
}

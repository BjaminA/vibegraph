/** Writes one structured line to standard output. */
export function logEvent(name: string, fields: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), name, ...fields }));
}

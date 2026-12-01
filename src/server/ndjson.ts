// One JSON value per line from a child process, parsed as each line ends
// (2026-10-26: on a 1,905-file project the thread batch, read as one document,
// passed the longest string Node can hold, and the RangeError thrown in the
// stream callback took the whole server down). A line is kept as bytes until
// it is complete; a line that cannot be read is counted, never thrown.
//
// 2026-11-11: repeated strings are interned as they are parsed. A thread batch
// repeats the same ids, labels, files and previews in thread after thread (a
// test reaches the same runtime as the next one): on a 900-file project with
// 8,101 threads (1.4 GB of lines) the parsed objects took 1.32 bytes of heap
// per byte of JSON, 0.48 with interning. The values are equal strings, so no
// reader can tell. The server and the CLI (regen_polyglot.mjs) both read here.

/** A JSON.parse reviver that hands back one copy of each repeated string, for
 *  as long as the caller keeps it: one per load, dropped after, so a long-lived
 *  process never keeps the strings of an envelope it has let go. */
export function newInterner(): (key: string, value: unknown) => unknown {
  const strings = new Map<string, string>();
  return (_key, value) => {
    if (typeof value !== "string") return value;
    const hit = strings.get(value);
    if (hit !== undefined) return hit;
    strings.set(value, value);
    return value;
  };
}

export class NdjsonReader<T = unknown> {
  private parts: Buffer[] = [];
  private intern: ReturnType<typeof newInterner> | null = newInterner();
  readonly items: T[] = [];
  /** lines that were not JSON (or too long to read as one string) */
  bad = 0;
  bytes = 0;

  push(chunk: Buffer): void {
    this.bytes += chunk.length;
    let at = 0;
    for (let nl = chunk.indexOf(10, at); nl >= 0; nl = chunk.indexOf(10, at)) {
      const piece = chunk.subarray(at, nl);
      this.parse(this.parts.length ? Buffer.concat([...this.parts, piece]) : piece);
      this.parts = [];
      at = nl + 1;
    }
    if (at < chunk.length) this.parts.push(Buffer.from(chunk.subarray(at)));
  }

  end(): void {
    if (this.parts.length) this.parse(Buffer.concat(this.parts));
    this.parts = [];
    this.intern = null; // the objects keep the strings they share; the table goes
  }

  private parse(line: Buffer): void {
    if (!line.length) return;
    try { this.items.push(JSON.parse(line.toString("utf-8"), this.intern ?? undefined) as T); } catch { this.bad++; }
  }
}

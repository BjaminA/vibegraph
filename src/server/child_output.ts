// A derived step's output, held as bytes and bounded (2026-10-26: on a
// 1,905-file project the thread batch passed the longest string Node can
// hold, 536,870,888 characters, and `stdout += chunk` threw inside the stream
// callback, which took the whole server down). Past the bound the child is
// stopped and the step fails with a reason, as any other failed step does;
// stderr keeps its last 20,000 characters. The input side is guarded too: a
// payload too large to serialise fails the step instead of throwing.

import type { ChildProcess } from "child_process";

export const MAX_CHILD_OUTPUT = 500 * 1024 * 1024;

export interface CollectedOutput {
  /** the output as JSON, or why there is none */
  json(): { value?: any; error?: string };
  stderr(): string;
}

export function collectOutput(child: ChildProcess, max = MAX_CHILD_OUTPUT): CollectedOutput {
  const chunks: Buffer[] = [];
  let bytes = 0;
  let over = false;
  let err = "";
  child.stdout?.on("data", (b: Buffer) => {
    if (over) return;
    if (bytes + b.length > max) { over = true; chunks.length = 0; try { child.kill(); } catch { /* gone */ } return; }
    chunks.push(b);
    bytes += b.length;
  });
  child.stderr?.on("data", (b: Buffer) => { err = (err + b.toString("utf-8")).slice(-20_000); });
  return {
    json() {
      if (over) return { error: `its output passed ${Math.round(max / 1048576)} MB, more than one message can hold` };
      try { return { value: JSON.parse(Buffer.concat(chunks).toString("utf-8")) }; } catch (e: any) { return { error: String(e?.message ?? e).slice(0, 200) }; }
    },
    stderr: () => err,
  };
}

/** Write a JSON payload to a child's stdin; false (and the child stopped) when it is too large to serialise. */
export function writeJson(child: ChildProcess, payload: unknown): boolean {
  let text: string;
  try { text = JSON.stringify(payload); } catch { try { child.kill(); } catch { /* gone */ } return false; }
  child.stdin?.write(text);
  child.stdin?.end();
  return true;
}

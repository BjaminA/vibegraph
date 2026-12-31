import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const LOUDNESS = "loudnorm=I=-16:TP=-1.5:LRA=11";

/** Writes an MP3 at the loudness podcast apps expect. */
export async function toMp3(source: string, target: string): Promise<void> {
  await run("ffmpeg", ["-y", "-i", source, "-af", LOUDNESS, "-b:a", "128k", target]);
}

/** How long a recording lasts, to the nearest second. */
export async function lengthInSeconds(file: string): Promise<number> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Math.round(Number(stdout));
}

const ACCEPTED = new Set(["audio/wav", "audio/flac", "audio/mpeg"]);
const LARGEST_BYTES = 2_000_000_000;

/** Why a recording cannot be taken, or null when it can. */
export function refusal(type: string, bytes: number): string | null {
  if (!ACCEPTED.has(type)) return `cannot read ${type}`;
  if (bytes > LARGEST_BYTES) return "the recording is too large";
  return null;
}

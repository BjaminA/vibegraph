/** Reads one line from the belt scales, such as "ST,GS,+  2.450kg". */
export function parseScales(line: string): { steady: boolean; grams: number } | null {
  const match = /^(ST|US),GS,([+-])\s*([\d.]+)kg$/.exec(line.trim());
  if (!match) return null;
  const grams = Math.round(Number(match[3]) * 1000);
  return { steady: match[1] === "ST", grams: match[2] === "-" ? -grams : grams };
}

// The missing-deps chip's words (DepsBanner.tsx), pure so test/tip.test.mjs
// reads them without a page.

export interface MissingDep { module: string; files: string[]; declaredIn?: string }

const LISTED = 6;

/** The tooltip text: one line per package, then what it costs. */
export function depsTip(missing: MissingDep[]): string {
  const lines = missing.slice(0, LISTED).map((m) => {
    const by = m.files[0] + (m.files.length > 1 ? ` and ${m.files.length - 1} more` : "");
    const named = m.declaredIn ? `named in ${m.declaredIn}` : "no requirements file names it";
    return `\`${m.module}\` · imported by ${by} · ${named}`;
  });
  if (missing.length > LISTED) lines.push(`and ${missing.length - LISTED} more`);
  return [...lines, "", "Calls into these stay unresolved in node tooltips. The map, threads and rules are not affected."].join("\n");
}

export function depsHeading(n: number): string {
  return n === 1 ? "1 package not installed for VibeGraph" : `${n} packages not installed for VibeGraph`;
}

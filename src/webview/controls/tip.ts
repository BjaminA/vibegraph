// One tooltip for the whole app (2026-12-21, Ben: "modular css code so we can
// apply styling to all tool tips on this nav bar"). The browser's own `title`
// tooltip cannot be styled, is slow, and shows one unbroken line. Any element
// that carries `data-tip` gets the shared one instead (TipLayer.tsx draws it,
// styles/tooltip.css styles it):
//
//   data-tip="Plan — a hypothetical design and how the code measures up"
//   data-tip-title="Heading"     optional; else the text before " — " is one
//   data-tip-tone="warning"      optional; heading in the warning accent
//
// A line break in the text starts a new line; `backticks` mark code. These
// two functions are pure, so the reading and the placement are tested without
// a page (test/tip.test.mjs).

export interface TipContent {
  title?: string;
  lines: string[];
}

/** Text before " — " is a heading when it is short and on the first line. */
const HEADING_MAX = 48;

export function readTip(text: string, title?: string | null): TipContent {
  const body = String(text ?? "").trim();
  if (title) return { title, lines: body ? body.split("\n") : [] };
  const firstBreak = body.indexOf("\n");
  const firstLine = firstBreak < 0 ? body : body.slice(0, firstBreak);
  const dash = firstLine.indexOf(" — ");
  if (dash > 0 && dash <= HEADING_MAX) {
    const rest = body.slice(dash + 3).trim();
    return { title: firstLine.slice(0, dash).trim(), lines: rest ? rest.split("\n") : [] };
  }
  return { lines: body ? body.split("\n") : [] };
}

/** A line as runs of plain text and `code`. */
export function codeRuns(line: string): Array<{ code: boolean; text: string }> {
  return line.split("`").map((text, i) => ({ code: i % 2 === 1, text })).filter((r) => r.text);
}

export interface Box { left: number; top: number; width: number; height: number }

/** Below the target, centred, kept inside the window; above when below has
 *  no room and above has more. `gap` is the space to the target, `margin` the
 *  space kept to the window's edge. */
export function placeTip(target: Box, tip: { width: number; height: number },
  view: { width: number; height: number }, gap = 8, margin = 8,
): { left: number; top: number; side: "below" | "above" } {
  const below = target.top + target.height + gap;
  const above = target.top - gap - tip.height;
  const fitsBelow = below + tip.height <= view.height - margin;
  const side = fitsBelow || above < margin && view.height - below >= target.top ? "below" : "above";
  const top = side === "below" ? below : Math.max(margin, above);
  const centred = target.left + target.width / 2 - tip.width / 2;
  const left = Math.min(Math.max(margin, centred), Math.max(margin, view.width - margin - tip.width));
  return { left: Math.round(left), top: Math.round(top), side };
}

// PROMISES IN THE REQUEST (2026-12-19): the one delivery that measured as
// working. On eight made-up feature tasks in three outside projects, 16 runs an
// arm, the feature gave what the promise owes in 13 when that promise was
// written in the request, in 10 when its whole group was, and in 1 to 4 by
// every hook (context at the prompt, an ask at the turn's end, a hold before
// the first write, a hold before the first step). By hook the promise was seen
// and acknowledged; in the request it was built.
//
// So wherever VibeGraph or a person composes the request, the routed group is
// appended to it as a section of the request itself. The wording is the
// measured one. A hook cannot do this: it adds context beside a prompt and
// cannot rewrite the prompt.
//
// Named limits: the group is chosen by words (promise_route.ts), so a request
// in words no promise uses gets no section, and a wrong group costs a few lines.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Promise_, readPromises } from "../shared/promises.ts";
import { routePromises } from "./promise_route.ts";
import { tokenizeQuestion } from "./thread_remit.ts";

export const TICKET_HEADING = "## What this product owes the people who use it";
const LEAD = "When you build or change something, check it against this list: the person must end up with the result it states, in what you add and in what you change.";
const FILES = [join(".vibegraph", "promises.json"), join("direction-truth", "directions.json")];

/** The project's confirmed promises; none when no file, or one that does not read. */
export function confirmedPromises(absRoot: string): Promise_[] {
  for (const rel of FILES) {
    const path = join(absRoot, rel);
    if (!existsSync(path)) continue;
    try { return readPromises(JSON.parse(readFileSync(path, "utf8"))).promises.filter((p) => p.decision === "confirmed"); } catch { return []; }
  }
  return [];
}

export interface TicketPromises { section: string; ids: string[]; groups: string[] }

const lineOf = (p: Promise_) => `- ${p.text}${p.wrong ? ` (If it goes wrong: ${p.wrong})` : ""}`;

/** The section for this request, or null when no group fits or it has one already. */
export function ticketPromises(all: readonly Promise_[], request: string): TicketPromises | null {
  if (!all.length || request.includes(TICKET_HEADING)) return null;
  const r = routePromises(all, { text: request, files: [...tokenizeQuestion(request).files] });
  if (!r.promises.length) return null;
  return { section: `${TICKET_HEADING}\n\n${LEAD}\n\n${r.promises.map(lineOf).join("\n")}\n`, ids: r.promises.map((p) => p.id), groups: r.groups.map((g) => g.name) };
}

/** The request with its section after it; the request itself when nothing fits. */
export function requestWithPromises(absRoot: string, request: string): { text: string; added: TicketPromises | null } {
  if (process.env.VG_PUSH_PROMISES === "0") return { text: request, added: null };
  const added = ticketPromises(confirmedPromises(absRoot), request);
  return { text: added ? `${request.trimEnd()}\n\n\n${added.section}` : request, added };
}

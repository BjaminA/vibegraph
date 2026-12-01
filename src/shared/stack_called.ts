// A tool's "called on" line (the Stack panel), and what a slim test thread is
// to the page (bench h021, VG_TEST_THREADS=slim). Pure, webview-safe.
//
// PRESENT (a thread's files hold the tool) and CALLED (one of its boundaries
// reaches the tool) are different facts. A test thread kept as its reach only
// was not read for calls, so it is in neither "called" nor "not called": it is
// counted apart and said as such.

/** present / called / unread → the one line the panel prints */
export function calledLine(present: number, called: number, unread: number): string {
  const asked = present - unread;
  const tail = unread ? `; ${unread} test thread(s) not read for calls` : "";
  if (called === 0) {
    return asked > 0
      ? `present in ${asked} thread(s), called on none${tail}`
      : `present in ${present} thread(s), none of them read for calls (tests kept as their reach only)`;
  }
  const more = asked - called;
  return `called on ${called} thread(s)${more > 0 ? `; present in ${more} more` : ""}${tail}`;
}

/** A thread the envelope holds as its reach only: the page asks the server for
 *  the whole thread when a person opens it (the on-demand extract path). */
export function isSlimThread(t: unknown): boolean {
  return !!t && typeof t === "object" && (t as { slim?: unknown }).slim === true;
}

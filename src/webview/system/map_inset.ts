// Where the architecture map's first view starts (2026-12-07, plan feedback 3,
// re-checked on a real plan): the lens and groups bars take the top 136px, and
// the Brief card is drawn below them at the left, so a first card placed at
// the inset sat under it with its title hidden. When the Brief card is there
// (collapsed: open, it is being read, not chrome), the map starts below it.

/** The bars over the map: what readableViewport keeps clear. */
export const MAP_INSET = { top: 136, left: 0, pad: 24, right: 64 };

/** The inset for the map in `wrap`, clear of the collapsed Brief card. */
export function mapInset(wrap: Element | null | undefined): typeof MAP_INSET {
  const brief = wrap?.ownerDocument?.querySelector("[data-brief-card]");
  if (!wrap || !brief) return MAP_INSET;
  const w = wrap.getBoundingClientRect(), b = brief.getBoundingClientRect();
  if (!b.height || b.height > 80) return MAP_INSET;
  // readableViewport puts the content at top + pad
  const top = Math.ceil(b.bottom - w.top + 8 - MAP_INSET.pad);
  return top > MAP_INSET.top ? { ...MAP_INSET, top: Math.min(top, 240) } : MAP_INSET;
}

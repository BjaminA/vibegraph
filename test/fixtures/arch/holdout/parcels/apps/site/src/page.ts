const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ENTITIES[c]);

/** One plain page in the site's frame. The body is already HTML. */
export function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><title>${escape(title)}</title><link rel="stylesheet" href="/site.css"></head><body><h1>${escape(title)}</h1>${body}</body></html>`;
}

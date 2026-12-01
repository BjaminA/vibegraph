// What a draft may quote, by id (2026-10-27, PLAN-M-PLANFLOW C2): the ids the
// source registry (src/server/sources.ts) gives each source, and the words a
// person reads for them. Webview-safe, no imports.
//
//   plan:description      the person's description of what to build
//   plan:objective        the plan's objective
//   scope:<line>          an AGREED plan scope line
//   brief:<part>:<n>      a RATIFIED Brief line
//   rule:<id>             a stated rule
//   doc:<ref>             a document handed over or the project's own prose
//   spec:<tool>:<ref>     a page a software spec was drafted from

/** One source id in words. */
export function sourceWords(id: string): string {
  if (id === "plan:description") return "your description";
  if (id === "plan:objective") return "the plan's objective";
  const [kind, ...rest] = id.split(":");
  const arg = rest.join(":");
  switch (kind) {
    case "scope": return `the agreed plan scope (${arg})`;
    case "brief": return `the ratified Brief (${arg.replace(":", " ")})`;
    case "rule": return `rule ${arg}`;
    case "doc": return `the document ${arg}`;
    case "spec": return `the ${rest[0]} spec's source ${rest.slice(1).join(":")}`;
    default: return id;
  }
}

/** Where a quote came from, in words: "your description", "the agreed plan scope (s3)". */
export function groundingWords(ids: readonly string[] | undefined): string {
  if (!ids?.length) return "your description";
  const words = [...new Set(ids.map(sourceWords))];
  return words.length > 2 ? `${words.slice(0, 2).join(", ")} and ${words.length - 2} more` : words.join(" and ");
}

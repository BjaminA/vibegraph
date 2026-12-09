// E8 (PLAN-M-EXPLAIN.md, 2026-12-08): the Explain page as one self-contained
// HTML file, for a person. The same sections and lines as explain.md
// (explain_page.ts), each line with its kind as a chip and its source beside
// it; the system map drawn by the map's own SVG (arch_svg.ts), the plan on it
// dashed. No script, no outside fetch, light and dark by the reader's setting.
// Byte-stable for a given page.
import type { ArchModelRecord } from "../shared/protocol";
import type { ExplainKind, ExplainLine, ExplainPage } from "./explain_page.ts";
import { renderArchSvg } from "./arch_svg.ts";
import { defineTerm } from "../shared/describe_vocab.ts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const code = (s: string) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");

// the kinds' definitions are the `kind` facet of describe-vocabulary.json
const KIND_WORDS = Object.fromEntries((["DERIVED", "STATED", "PLANNED", "OBSERVED", "PROPOSED"] as const)
  .map((k) => [k, defineTerm(`kind:${k.toLowerCase()}`) ?? k])) as Record<ExplainKind, string>;

const CSS = `:root{--bg:hsl(222 18% 9%);--panel:hsl(222 15% 13%);--text:hsl(220 20% 92%);--text2:hsl(220 12% 72%);--muted:hsl(220 9% 56%);--line:hsl(222 12% 22%);
--DERIVED:hsl(172 55% 50%);--STATED:hsl(38 60% 60%);--PLANNED:hsl(212 70% 66%);--OBSERVED:hsl(268 55% 72%);--PROPOSED:hsl(190 20% 62%);--stale:hsl(0 70% 64%)}
@media (prefers-color-scheme: light){:root{--bg:hsl(220 20% 98%);--panel:hsl(0 0% 100%);--text:hsl(222 25% 14%);--text2:hsl(222 12% 30%);--muted:hsl(220 9% 44%);--line:hsl(220 14% 88%);
--DERIVED:hsl(172 60% 28%);--STATED:hsl(34 60% 34%);--PLANNED:hsl(212 70% 40%);--OBSERVED:hsl(268 45% 44%);--PROPOSED:hsl(190 25% 34%);--stale:hsl(0 65% 40%)}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:1040px;margin:0 auto;padding:32px 24px 64px}h1{font-size:24px;margin:0 0 8px}h2{font-size:20px;margin:48px 0 4px}h3{font-size:14px;margin:24px 0 8px;color:var(--text2)}
.from{color:var(--muted);font-size:12px;margin:0 0 12px}.lede{color:var(--text2);margin:0 0 16px}.legend{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
ul{list-style:none;margin:0;padding:0}li{display:grid;grid-template-columns:96px 1fr;gap:12px;padding:8px 0;border-top:1px solid var(--line)}
.k{font:600 11px/20px JetBrains Mono,ui-monospace,monospace;letter-spacing:.02em;border:1px solid currentColor;border-radius:4px;text-align:center;height:20px;align-self:start}
.k.PLANNED,.k.PROPOSED{border-style:dashed}${(["DERIVED", "STATED", "PLANNED", "OBSERVED", "PROPOSED"] as const).map((k) => `.k.${k}{color:var(--${k})}`).join("")}
.cite{display:block;color:var(--muted);font-size:12px;overflow-wrap:anywhere}.stale{color:var(--stale);font-weight:600;font-size:12px}li.old .t{color:var(--muted)}
code{font:12px JetBrains Mono,ui-monospace,monospace;background:var(--panel);padding:0 4px;border-radius:4px}.empty{color:var(--muted);font-style:italic}
.map{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:8px;overflow:auto;margin:12px 0}.map svg{display:block;max-width:100%;height:auto}
nav{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;margin:16px 0 0}nav a{color:var(--text2)}`;

function line(l: ExplainLine): string {
  return `<li${l.old ? ' class="old"' : ""} data-terms="${esc(l.terms.join(" "))}"><span class="k ${l.kind}" title="${esc(KIND_WORDS[l.kind])}">${l.kind}</span><div><span class="t">${code(l.text)}</span>${l.stale ? ` <span class="stale">[${esc(l.stale)}]</span>` : ""}${l.cite ? `<span class="cite">${code(l.cite)}</span>` : ""}</div></li>`;
}

export function explainHtml(p: ExplainPage, model: ArchModelRecord | null): string {
  const title = `How ${p.title}${p.subsystem ? ` · ${p.subsystem}` : ""} is set up`;
  const svg = model ? renderArchSvg(model, "overview") : null;
  const body: string[] = [
    `<h1>${esc(title)}</h1>`,
    `<p class="lede">Written by VibeGraph from the code and the project's stated files, with no model. Each line says its kind; a red note in brackets says its source moved on (STALE, GONE or OLD).</p>`,
    `<div class="legend">${(Object.keys(KIND_WORDS) as ExplainKind[]).filter((k) => p.counts[k]).map((k) => `<span class="k ${k}" title="${esc(KIND_WORDS[k])}">&nbsp;${k} · ${p.counts[k]}&nbsp;</span>`).join("")}</div>`,
    `<p class="from">${(Object.keys(KIND_WORDS) as ExplainKind[]).map((k) => `${k}: ${esc(KIND_WORDS[k])}`).join(" · ")}. Written ${esc(p.at.slice(0, 16).replace("T", " "))} UTC.</p>`,
    `<nav>${p.sections.map((s) => `<a href="#${s.id}">${s.n}. ${esc(s.title)}</a>`).join("")}</nav>`,
  ];
  for (const s of p.sections) {
    body.push(`<section id="${s.id}"><h2>${s.n}. ${esc(s.title)}</h2><p class="from">From: ${code(s.from)}</p>`);
    if (s.id === "map" && svg?.svg) body.push(`<div class="map" role="img" aria-label="${esc(svg.alt)}">${svg.svg}</div>`);
    const any = s.lines.length || (s.blocks ?? []).some((b) => b.lines.length);
    if (!any) body.push(`<p class="empty">${code(s.empty ?? "Nothing.")}</p>`);
    if (s.lines.length) body.push(`<ul>${s.lines.map(line).join("")}</ul>`);
    for (const b of s.blocks ?? []) if (b.lines.length) body.push(`<h3>${esc(b.title)}</h3><ul>${b.lines.map(line).join("")}</ul>`);
    body.push("</section>");
  }
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${body.join("\n")}</main></body></html>\n`;
}

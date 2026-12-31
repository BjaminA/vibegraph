// M-LANG1 (PLAN-M-LANG.md) — the one language table. Webview-safe: pure
// data + pure string functions, no node imports. The server-side frontend
// registry (src/server/languages.ts) builds command dispatch on top of
// this; the webview reads Monaco languages and capability gates from it.
//
// A language appears here ONLY when its frontend milestone lands — file
// discovery, watching, and parsing route through this table, so an
// unregistered language literally cannot enter the pipeline.

import type { LanguageId } from "./protocol";

export type { LanguageId };

export interface LanguageInfo {
  id: LanguageId;
  label: string;
  /** Extensions including the dot, lower-case (".py"). First is canonical. */
  extensions: string[];
  /**
   * M-CMD.1 — interpreter basenames this language answers to in a `#!` line,
   * for files that carry NO extension. a private production codebase's `bin/ops-run` is the
   * case: a `#!/usr/bin/env bash` script with no suffix, the only command a
   * Wave peer may execute, and invisible to an extension-only walker.
   *
   * Registry-shaped on purpose (the M-LANG1 rule: a language enters the
   * pipeline by registration, never by a special case somewhere else). A
   * language with no plausible shebang simply omits it, and an extensionless
   * file whose interpreter no language claims stays out of the IR.
   */
  interpreters?: string[];
  /**
   * RC2 (2026-10-22) — extensions this frontend reads only when EVIDENCE says
   * the file is source (src/server/source_admission.ts): a deploy config, a
   * manifest or a parsed file names it, or it is a Worker or a `#!` script.
   * Never by extension alone, so bundled and browser-served output stays out.
   */
  evidenceExtensions?: string[];
  /** RC2 — host pages whose inline scripts this frontend reads, read-only
   *  (scripts/frontends/inline_scripts.mjs; lines map one to one). */
  embeddedIn?: string[];
  /** 2026-10-30: files, by PATH, whose scripts this frontend reads as part of
   *  the file (scripts/frontends/embedded_shell.mjs; lines map one to one) and,
   *  unlike a page, may edit in place; `monaco` is how the file itself is shown. */
  embeddedAt?: Array<{ host: string; path: RegExp; monaco: string }>;
  /** The Monaco language for an extension that is not `monacoLanguage`'s. */
  monacoByExtension?: Record<string, string>;
  /** Monaco editor language id ("python" | "shell" | "typescript" | "cpp"). */
  monacoLanguage: string;
  /** Markdown fence tag for LLM prompts (```python). */
  fenceTag: string;
  /**
   * What the runtime can actually DO for this language. UI affordances
   * must gate on these — an edit button for a language with no rewriter
   * would violate affordance-must-match-operation.
   */
  capabilities: {
    /** CST-patch edit path (rewriter + formatter + diff confinement). */
    edit: boolean;
    /** run-block / run-to-node execution + synthesis floors. */
    run: boolean;
    /**
     * PLAN-M-RUNTIME phase 3 — TRACE runs: execute an entry point once and
     * record what every call site really called.
     *
     * Separate from `run` on purpose. They are different operations behind
     * different floors, and conflating them would be a safety bug: bash has
     * a trace floor (scripts/trace_bash.mjs neutralises PATH so no external
     * program can execute) and NO run floor, so `trace: true, run: false` is
     * the honest pair. Turning `run` on to unlock tracing would have handed
     * bash the run-to-node and Observe buttons, which have nothing behind
     * them.
     */
    trace: boolean;
    /** The PyTorch architecture view. */
    architecture: boolean;
  };
}

export const LANGUAGES: readonly LanguageInfo[] = [
  {
    id: "python",
    label: "Python",
    extensions: [".py"],
    interpreters: ["python", "python3"],
    monacoLanguage: "python",
    fenceTag: "python",
    capabilities: { edit: true, run: true, trace: true, architecture: true },
  },
  {
    // M-LANG2 read-only; M-LANG4 landed the edit floor
    // (rewrite_bash.mjs: span-splice + shfmt candidates under the SAME
    // diff-confinement check as cst_rewrite.py, shared-vector-pinned).
    // shfmt missing ⇒ the verified-but-unformatted candidate is used
    // ({formatted:false}) — the exact black-unavailable ladder; the
    // confinement check is never skipped. run has no milestone yet.
    interpreters: ["bash", "sh"],
    id: "bash",
    label: "Bash",
    extensions: [".sh", ".bash"],
    monacoLanguage: "shell",
    fenceTag: "bash",
    // trace WITHOUT run (PLAN-M-RUNTIME phase 3): the trace floor makes
    // external execution impossible rather than predicting it, which is the
    // only shape that works for a language whose whole job is to shell out.
    // There is still no RUN floor, so run-to-node and Observe stay off.
    capabilities: { edit: true, run: false, trace: true, architecture: false },
    // 2026-10-30: shell inside another file, read and edited as part of it
    // (the paths mirror embedded_shell.mjs's hosts, which test:launch-shell pins)
    embeddedAt: [
      { host: "github-workflow", path: /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/i, monaco: "yaml" },
      { host: "github-action", path: /(^|\/)action\.ya?ml$/i, monaco: "yaml" },
      { host: "dockerfile", path: /(^|\/)((Docker|Container)file([.][\w.-]+)?|[\w.-]+\.(Dockerfile|dockerfile))$/, monaco: "dockerfile" },
      { host: "procfile", path: /(^|\/)Procfile([.][\w-]+)?$/, monaco: "shell" },
      { host: "systemd", path: /(^|\/)[\w@.-]+\.service$/, monaco: "ini" },
    ],
  },
  {
    // M-LANG3 — read-only frontend (tree-sitter-typescript). ONLY
    // .ts/.tsx: registering .js/.jsx would pull the M19 system tier's
    // deliberately TEXT-scanned web frontends into the IR
    // (test/fixtures/system/system_demo/web is the collision proof) —
    // that tension gets its own decision before .js registration.
    // M-LANG5b landed the edit floor (rewrite_jsts.mjs: span-splice +
    // prettier candidates — SPAN-SCOPED via rangeStart/rangeEnd, the
    // project's .prettierrc respected — under the SHARED confinement
    // check; prettier unavailable ⇒ verified-but-unformatted
    // {formatted:false}, the check never skipped). run: no milestone.
    id: "jsts",
    label: "TypeScript",
    // M-CMD.1 — `.mjs`/`.cjs` JOIN `.ts`/`.tsx`; `.js`/`.jsx` still do not.
    // The deferral above is about BROWSER-SERVED frontend files, and the
    // collision it names is one file: system_demo/web/src/api.jsx. Measured
    // before changing it: (1) `_SCAN_EXT` in build_system_tier.py already
    // contains `.ts` and `.tsx`, which ARE registered, so being text-scanned
    // has never precluded registration; (2) every `.mjs` in this repo's
    // fixtures is a spawn STUB (fake_claude_*.mjs, fake_worker.mjs) that no
    // VG_FIXTURE ever points at, so nothing here changes shape. The cost of
    // leaving them out was measured on a real codebase: 58 of 77 parsed
    // `.sh` files existed only to exec a sibling `.mjs` nobody parsed, so
    // every one of those threads stopped at the doorway
    // (an internal field review B1). `.js`/`.jsx` keep their deferral.
    // RC2 (2026-10-22): ...as a deferral BY EXTENSION. A `.js` the evidence
    // names as source is read (a Worker, a `#!` script, a manifest's main), and
    // a page's inline scripts are read; the rest stays out and is listed in the
    // coverage ledger, never skipped in silence.
    extensions: [".ts", ".tsx", ".mjs", ".cjs"],
    evidenceExtensions: [".js", ".jsx"],
    embeddedIn: [".html", ".htm"],
    monacoByExtension: { ".js": "javascript", ".jsx": "javascript", ".html": "html", ".htm": "html" },
    interpreters: ["node"],
    monacoLanguage: "typescript",
    fenceTag: "typescript",
    capabilities: { edit: true, run: false, trace: false, architecture: false },
  },
  {
    // M-LANG5a — read-only frontend (tree-sitter-cpp), NO
    // compile_commands.json: linking follows the header convention
    // (include "x.h" → x.h + companion x.cpp/.cc), overloads refuse to
    // link (unresolved — a named resolution gap), template dispatch is
    // dynamic. Edit floor (2026-09-25): rewrite_cpp.mjs — the span-splice
    // core with this frontend's builder, clang-format scoped to the edited
    // lines when installed, the raw verified splice otherwise; run stays off
    // (a compiled language needs a build and its own consent story).
    id: "cpp",
    label: "C++",
    extensions: [".cpp", ".cc", ".cxx", ".hpp", ".hh", ".hxx", ".h"],
    monacoLanguage: "cpp",
    fenceTag: "cpp",
    capabilities: { edit: true, run: false, trace: false, architecture: false },
  },
  {
    // M-RUST — read-only frontend (tree-sitter-rust). Linking follows
    // CARGO convention, which unlike C++'s header convention is
    // deterministic: the parser reads the manifest above each file and
    // stamps `crateName`/`cratePath`, so `mod x;` and `use crate::a::b`
    // resolve to real files. Rust has no overloading, so a PATH call
    // (`Router::new`) links; a METHOD call needs the receiver's type and
    // stays `dynamic`; a turbofish is compile-time dispatch and stays
    // `dynamic`. Edit floor (2026-09-25): rewrite_rust.mjs — the
    // span-splice core with this frontend's builder, whole-file rustfmt when
    // installed (stable rustfmt cannot scope to lines, so confinement rejects
    // it on a file that is not rustfmt-clean), the raw verified splice
    // otherwise. A run floor for a COMPILED language needs a build plus a
    // consent story for build.rs (which executes arbitrary code at build
    // time — the import-time effects class), so it is its own conversation.
    id: "rust",
    label: "Rust",
    extensions: [".rs"],
    monacoLanguage: "rust",
    fenceTag: "rust",
    capabilities: { edit: true, run: false, trace: false, architecture: false },
  },
  {
    // M-SQL (docs/history/PLAN-M-SQL.md) — the sixth language, read through
    // one reader (scripts/frontends/sql/read_sql.mjs) that SQL text in the
    // other five languages goes through too. A .sql file is its statements
    // in order, each a `call` with effectKind db and its dissection on
    // `sql`; CREATE FUNCTION is a function_def. Edit floor (M-SQL.7):
    // rewrite_sql.mjs, the span-splice core with this builder, no formatter,
    // refusing only an edit that ADDS parse errors (a partly-read file stays
    // editable). Running SQL needs a database and a consent story, so run and
    // trace stay off.
    id: "sql",
    label: "SQL",
    extensions: [".sql"],
    monacoLanguage: "sql",
    fenceTag: "sql",
    capabilities: { edit: true, run: false, trace: false, architecture: false },
  },
  {
    // GDScript, the seventh language (h036), read-only: files and references.
    // One frontend reads a Godot project's three kinds of text, because a
    // script is reached through the other two: a scene names the script on its
    // nodes, project.godot the main scene and the autoloads. A call links when
    // the source names the class it is made on; a call on a value whose type is
    // not written is a gap, counted, never guessed (link_gdscript.mjs). No
    // rewriter and no tracer, so every capability is off. Monaco has no
    // GDScript; Python's colours are the nearest.
    id: "gdscript",
    label: "GDScript",
    extensions: [".gd", ".tscn", ".godot"],
    monacoLanguage: "python",
    monacoByExtension: { ".tscn": "ini", ".godot": "ini" },
    fenceTag: "gdscript",
    capabilities: { edit: false, run: false, trace: false, architecture: false },
  },
];

const BY_ID = new Map(LANGUAGES.map((l) => [l.id, l]));

export function languageById(id: string | null | undefined): LanguageInfo | null {
  return (id && BY_ID.get(id as LanguageId)) || null;
}

const extOf = (filePath: string): string => {
  const dot = filePath.lastIndexOf(".");
  return dot === -1 || filePath.lastIndexOf("/") > dot ? "" : filePath.slice(dot).toLowerCase();
};

/** The language a file's OWN extension registers: what the walk reads unconditionally. */
export function languageForOwnExtension(filePath: string): LanguageInfo | null {
  const ext = extOf(filePath);
  return (ext && LANGUAGES.find((l) => l.extensions.includes(ext))) || null;
}

/** RC2 — how a file not registered by extension may still be read: by evidence, or as a page. */
export function admissionFor(filePath: string): { lang: LanguageInfo; by: "evidence" | "embedded"; host?: string; monaco?: string } | null {
  // by PATH first: a Dockerfile or a Procfile has no extension
  for (const lang of LANGUAGES) {
    const at = lang.embeddedAt?.find((e) => e.path.test(filePath));
    if (at) return { lang, by: "embedded", host: at.host, monaco: at.monaco };
  }
  const ext = extOf(filePath);
  if (!ext) return null;
  for (const lang of LANGUAGES) {
    if (lang.evidenceExtensions?.includes(ext)) return { lang, by: "evidence" };
    if (lang.embeddedIn?.includes(ext)) return { lang, by: "embedded" };
  }
  return null;
}

/** The language that READS a file path (or bare filename): its own extension,
 *  or the frontend that reads it when evidence admits it (RC2). A lookup for a
 *  file already in the IR; whether a file is walked is the walk's decision. */
export function languageForPath(filePath: string): LanguageInfo | null {
  return languageForOwnExtension(filePath) ?? admissionFor(filePath)?.lang ?? null;
}

/**
 * M-CMD.1 — the language a `#!` line names, or null.
 *
 * Handles both spellings (`#!/bin/bash`, `#!/usr/bin/env python3`) and
 * ignores arguments after the interpreter (`#!/bin/sh -e`). The match is on
 * the interpreter's BASENAME against the registry's `interpreters`, with a
 * trailing version digit tolerated (`python3.11` → `python3` → python), so
 * an interpreter no registered language claims returns null rather than a
 * guess. Pure string work: the caller does the reading.
 */
export function languageForShebang(firstLine: string): LanguageInfo | null {
  if (!firstLine.startsWith("#!")) return null;
  const words = firstLine.slice(2).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  // `env` delegates to its first non-flag argument (`env -S node --flag`).
  let interp = words[0];
  if (interp.split("/").pop() === "env") {
    const next = words.slice(1).find((w) => !w.startsWith("-"));
    if (!next) return null;
    interp = next;
  }
  const base = (interp.split("/").pop() ?? "").toLowerCase();
  const candidates = [base, base.replace(/[0-9.]+$/, "")];
  for (const lang of LANGUAGES) {
    if (!lang.interpreters) continue;
    if (candidates.some((c) => c && lang.interpreters!.includes(c))) return lang;
  }
  return null;
}

/**
 * Monaco language for a file path. Falls back to python: pre-M-LANG1
 * payloads carry no language, and every file the server serves today IS
 * python — an unknown path in the webview means "old data", not "new
 * language" (new languages arrive here by registration, never by default).
 */
export function monacoLanguageForPath(filePath: string | null | undefined): string {
  return monacoLanguageOf(filePath) ?? "python";
}

/** The Monaco language for a path, or null when no frontend reads it. */
export function monacoLanguageOf(filePath: string | null | undefined): string | null {
  const hosted = admissionFor(filePath ?? "");
  if (hosted?.monaco) return hosted.monaco;
  const lang = languageForPath(filePath ?? "");
  return lang ? lang.monacoByExtension?.[extOf(filePath ?? "")] ?? lang.monacoLanguage : null;
}

/**
 * Capability gates for a file path (python defaults for unknown/absent
 * paths, mirroring monacoLanguageForPath's fallback rationale). UI
 * affordances MUST consult this before rendering edit/run/Intent
 * actions — an edit button on a language with no rewriter would violate
 * affordance-must-match-operation.
 */
export function capabilitiesForPath(
  filePath: string | null | undefined,
): LanguageInfo["capabilities"] {
  // RC2 — a page's inline scripts are read, never edited: the rewriters
  // splice whole source files, and a page is not one. 2026-10-30: shell in a
  // workflow, an action or a launcher is edited in place (rewrite_bash.mjs
  // checks the file around it)
  const embedded = admissionFor(filePath ?? "");
  if (embedded?.by === "embedded") return { edit: !!embedded.host, run: false, trace: false, architecture: false };
  return (
    languageForPath(filePath ?? "")?.capabilities
    ?? { edit: true, run: true, trace: true, architecture: true }
  );
}

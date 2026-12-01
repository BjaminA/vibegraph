// A FILE STORE'S STRUCTURE, in the architecture map's inspector (2026-10-27,
// Ben: "expand the main subdir of the cache system … the node could state the
// structure in a diagram"). A store box (arch_stores.ts) names a folder; here
// that folder is drawn as a tree read from the disk (src/server/data_layout.ts):
// each sub-folder with a bar for its share of the store's bytes, its file count
// and kinds, opening to its own sub-folders and, when small, its files. The
// top starts open. A store named for a folder the project does not hold (an
// absolute path, or one the code makes when it runs) says so.

import React, { useState } from "react";
import { ChevronDown, ChevronRight, File, Folder } from "lucide-react";
import type { DataDir } from "../../server/data_layout";
import { dirSummary, findDataDirs, fmtBytes, useDataLayout } from "../sidepanel/dataLayoutStore";

const mono: React.CSSProperties = { fontFamily: "var(--font-mono)", fontSize: "var(--fs-11)" };
const line: React.CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 96px", alignItems: "center", gap: 8, minHeight: 20 };

/** A share of the store, as a neutral bar with its size over it. */
function Share({ bytes, total, title }: { bytes: number; total: number; title: string }) {
  const pct = total > 0 ? Math.max(2, Math.round((bytes / total) * 100)) : 0;
  return (
    <span title={title} style={{ position: "relative", height: 16, borderRadius: 4, background: "color-mix(in oklab, var(--border-edge) 40%, transparent)", overflow: "hidden" }}>
      <span style={{ position: "absolute", inset: 0, width: `${pct}%`, background: "color-mix(in oklab, var(--text-muted) 35%, transparent)" }} />
      <span style={{ ...mono, position: "relative", padding: "0 4px", lineHeight: "16px", color: "var(--text-primary)" }}>{fmtBytes(bytes)}</span>
    </span>
  );
}

function Branch({ d, total, depth, flipped, flip }: { d: DataDir; total: number; depth: number; flipped: ReadonlySet<string>; flip: (p: string) => void }) {
  const isOpen = (depth === 0) !== flipped.has(d.path);
  const opens = d.dirs.length > 0 || d.list.length > 0 || d.moreDirs > 0 || d.ownFiles > 0;
  return (
    <>
      <div data-store-dir={d.path} style={{ ...line, paddingLeft: depth * 12 }}>
        <button type="button" aria-expanded={opens ? isOpen : undefined} onClick={() => opens && flip(d.path)} title={`${d.path}/ · ${dirSummary(d)}`}
          style={{ ...mono, display: "flex", alignItems: "center", gap: 4, minWidth: 0, background: "none", border: "none", padding: 0, color: "var(--text-primary)", cursor: opens ? "pointer" : "default", textAlign: "left" }}>
          {opens ? (isOpen ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronRight size={16} strokeWidth={1.5} />) : <span style={{ width: 16, flexShrink: 0 }} />}
          <Folder size={16} strokeWidth={1.5} style={{ flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{depth === 0 ? d.path : d.name}/</span>
          <span style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>{` ${d.files.toLocaleString("en-GB")}${d.exts.length ? ` · ${d.exts[0].ext}` : ""}`}</span>
        </button>
        <Share bytes={d.bytes} total={total} title={dirSummary(d)} />
      </div>
      {isOpen && (
        <>
          {d.dirs.map((c) => <Branch key={c.path} d={c} total={total} depth={depth + 1} flipped={flipped} flip={flip} />)}
          {d.moreDirs > 0 && <div style={{ ...mono, color: "var(--text-muted)", paddingLeft: (depth + 1) * 12 + 20 }}>{`and ${d.moreDirs} more folder${d.moreDirs === 1 ? "" : "s"}`}</div>}
          {d.list.map((f) => (
            <div key={f.name} data-store-file={`${d.path}/${f.name}`} style={{ ...line, paddingLeft: (depth + 1) * 12 }}>
              <span style={{ ...mono, display: "flex", alignItems: "center", gap: 4, minWidth: 0, color: "var(--text-secondary)" }}>
                <span style={{ width: 16, flexShrink: 0 }} /><File size={16} strokeWidth={1.5} style={{ flexShrink: 0 }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
              </span>
              <Share bytes={f.bytes} total={total} title={fmtBytes(f.bytes)} />
            </div>
          ))}
          {!d.list.length && d.ownFiles > 0 && <div style={{ ...mono, color: "var(--text-muted)", paddingLeft: (depth + 1) * 12 + 20 }}>{`${d.ownFiles.toLocaleString("en-GB")} files here, not listed`}</div>}
        </>
      )}
    </>
  );
}

export function StoreStructure({ dir }: { dir: string }) {
  const layout = useDataLayout();
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const flip = (p: string) => setFlipped((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n; });
  if (!layout) return <div data-arch-store-structure="reading" style={{ marginTop: 8, color: "var(--text-muted)" }}>Reading the folder…</div>;
  const found = findDataDirs(layout, dir);
  if (!found.length) {
    return (
      <div data-arch-store-structure="none" style={{ marginTop: 8, color: "var(--text-muted)" }}>
        {`No folder named ${dir}/ inside the project: it may be an absolute path, or one the code makes when it runs.`}
      </div>
    );
  }
  return (
    <div data-arch-store-structure="found" style={{ marginTop: 8, display: "grid", gap: 2 }}>
      <div style={{ color: "var(--text-primary)", marginBottom: 4 }}>{found.length === 1 ? "What it holds" : `${found.length} folders named ${dir}/`}</div>
      {found.map((d) => <Branch key={d.path} d={d} total={d.bytes} depth={0} flipped={flipped} flip={flip} />)}
      <div style={{ color: "var(--text-muted)", marginTop: 4 }}>Read from the disk: names and sizes, nothing opened.</div>
    </div>
  );
}

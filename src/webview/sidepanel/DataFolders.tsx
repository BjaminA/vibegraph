// The Files panel's DATA AND OTHER FOLDERS (2026-10-27, src/server/data_layout.ts):
// under the parsed code, every folder that holds no source (data, caches,
// assets), each with its size, file count and kinds of file; a folder opens
// to its sub-folders and, when it holds a dozen files or fewer, its files.
// Names and sizes only: these files are not parsed, so a row opens nothing.

import React, { useState } from "react";
import { ChevronDown, ChevronRight, File, Folder, HardDrive } from "lucide-react";
import type { DataDir } from "../../server/data_layout";
import { dirSummary, fmtBytes, useDataLayout } from "./dataLayoutStore";

const row = (depth: number): React.CSSProperties => ({
  display: "flex", alignItems: "center", gap: 6, padding: `3px 8px 3px ${8 + depth * 12}px`,
  fontSize: "var(--fs-12)", fontFamily: "var(--font-mono)", color: "var(--text-secondary)", width: "100%", textAlign: "left",
  background: "transparent", border: "none", boxSizing: "border-box",
});
const muted: React.CSSProperties = { color: "var(--text-muted)", fontFamily: "var(--font-ui)", fontSize: "var(--fs-11)", whiteSpace: "nowrap" };

function DirRow({ d, depth, label, open, toggle }: { d: DataDir; depth: number; label: string; open: ReadonlySet<string>; toggle: (p: string) => void }) {
  const isOpen = open.has(d.path);
  const opens = d.dirs.length > 0 || d.list.length > 0 || d.moreDirs > 0 || d.ownFiles > 0;
  return (
    <>
      <button type="button" data-data-dir={d.path} aria-expanded={opens ? isOpen : undefined} title={`${d.path}/ · ${dirSummary(d)}`}
        onClick={() => opens && toggle(d.path)} style={{ ...row(depth), cursor: opens ? "pointer" : "default" }}>
        {opens ? (isOpen ? <ChevronDown size={16} strokeWidth={1.5} /> : <ChevronRight size={16} strokeWidth={1.5} />) : <span style={{ width: 16 }} />}
        <Folder size={16} strokeWidth={1.5} />
        <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}/</span>
        <span data-data-dir-summary style={{ ...muted, marginLeft: "auto", overflow: "hidden", textOverflow: "ellipsis" }}>{dirSummary(d)}</span>
      </button>
      {isOpen && (
        <>
          {d.dirs.map((c) => <DirRow key={c.path} d={c} depth={depth + 1} label={c.name} open={open} toggle={toggle} />)}
          {d.moreDirs > 0 && <div style={{ ...row(depth + 1), ...muted }}>{`and ${d.moreDirs} more folder${d.moreDirs === 1 ? "" : "s"}`}</div>}
          {d.list.map((f) => (
            <div key={f.name} data-data-file={`${d.path}/${f.name}`} style={row(depth + 1)}>
              <span style={{ width: 16 }} /><File size={16} strokeWidth={1.5} />
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
              <span style={{ ...muted, marginLeft: "auto" }}>{fmtBytes(f.bytes)}</span>
            </div>
          ))}
          {!d.list.length && d.ownFiles > 0 && <div style={{ ...row(depth + 1), ...muted }}>{`${d.ownFiles.toLocaleString("en-GB")} files here, not listed`}</div>}
        </>
      )}
    </>
  );
}

export function DataFolders() {
  const layout = useDataLayout();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (p: string) => setOpen((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n; });
  if (!layout?.roots.length) return null;
  return (
    <div data-data-folders style={{ padding: "8px 0", borderTop: "1px solid var(--border-edge)", display: "flex", flexDirection: "column" }}>
      <div title={`Folders with no parsed source: data, caches, assets. Names and sizes only; nothing is opened. Left out: ${layout.leftOut.join(", ")}, and a data file beside code.`}
        style={{ display: "flex", alignItems: "center", gap: 6, padding: "0 8px 4px", fontSize: "var(--fs-11)", color: "var(--text-muted)" }}>
        <HardDrive size={16} strokeWidth={1.5} />Data and other folders
      </div>
      {layout.roots.map((d) => <DirRow key={d.path} d={d} depth={0} label={d.path} open={open} toggle={toggle} />)}
      {layout.truncated && <div style={{ ...muted, padding: "4px 8px" }}>The walk stopped at 40,000 entries: some folders are partly counted.</div>}
    </div>
  );
}

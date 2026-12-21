// Missing-project-deps chip (NEXT-ACTIONS §2 — project-env awareness).
//
// The runtime resolves external callables by importing them from its
// own .pydeps PYTHONPATH, so an analyzed project's third-party deps
// must be installed there. Nothing used to surface the gap — the only
// symptom was silently-unresolved tooltips. Same presentational
// pattern as KeyBanner (dismissible toolbar chip, --accent-warning);
// parent owns dismiss state.
//
// 2026-12-21 — the shared tooltip says which packages, who imports each and
// whether a manifest names it. It no longer prints a `pip install` line: the
// list used to hold the project's own scripts, and that line named strangers'
// PyPI packages; an import name is not proof of a package name.

import React from "react";
import { PackageX, X } from "lucide-react";
import { depsHeading, depsTip, type MissingDep } from "./depsTip";

interface Props {
  missing: MissingDep[];
  dismissed: boolean;
  onDismiss: () => void;
  /** Unused since the banner became a toolbar chip; kept so callers compile. */
  top?: string;
}

export function DepsBanner({ missing, dismissed, onDismiss }: Props) {
  if (dismissed || missing.length === 0) return null;
  return (
    <div data-deps-banner tabIndex={0} aria-label={depsHeading(missing.length)}
      data-tip={depsTip(missing)} data-tip-title={depsHeading(missing.length)} data-tip-tone="warning"
      style={{
      // A compact chip INSIDE the toolbar (TopToolbar \`notices\`), not a
      // floating banner: centred under the toolbar it covered each view's own
      // controls (the System view's Subsystems / Architecture toggles, the
      // lens bar, the thread view's nests toggle). The full text is the tip.
      display: "flex", alignItems: "center", gap: 6,
      background: "color-mix(in oklab, var(--accent-warning) 12%, var(--bg-node))",
      border: "1px solid color-mix(in oklab, var(--accent-warning) 40%, transparent)",
      borderRadius: 6, padding: "4px 8px",
      fontSize: "var(--fs-11)", fontFamily: "var(--font-mono)",
      color: "var(--accent-warning)", whiteSpace: "nowrap", maxWidth: 160,
    }}>
      <PackageX size={14} strokeWidth={1.5} />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
        {missing.length}
      </span>
      <button onClick={onDismiss} aria-label="Dismiss" data-tip="Hide until the page reloads"
        style={{ background: "none", border: "none", color: "var(--accent-warning)",
          cursor: "pointer", padding: 0, display: "flex", alignItems: "center" }}>
        <X size={14} strokeWidth={1.5} />
      </button>
    </div>
  );
}

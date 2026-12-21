// A toolbar button (moved out of TopToolbar.tsx on 2026-12-21, when it took
// the shared tooltip: its `title` is drawn by controls/TipLayer.tsx).

import React, { useState } from "react";

export function ToolButton({
  active,
  disabled,
  onClick,
  title,
  // 2026-10-08 (Ben: "remove the colour from choosing the toggle"): the
  // toolbar is neutral — chosen is a highlight, never a hue. `accent` is
  // still accepted from callers and no longer drawn.
  accent: _accent,
  children,
  label,
  ...rest
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  /** Shown in the shared tooltip (controls/TipLayer.tsx), not as a browser
   *  `title`: "Name — what it does" reads as a heading and a line. */
  title: string;
  /** The accessible name of a button with no text (the theme switch). */
  label?: string;
  accent: string;
  // data-* passthrough for e2e hooks (M-AGENT2 added the first).
  [key: `data-${string}`]: boolean | string | undefined;
  children: React.ReactNode;
}) {
  const [hover, setHover] = useState(false);
  return (
    <button
      {...rest}
      onMouseEnter={() => !disabled && setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={() => !disabled && onClick()}
      data-tip={title}
      aria-label={label}
      disabled={disabled}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 5,
        background: active
          ? "color-mix(in oklab, var(--text-primary) 12%, transparent)"
          : (hover ? "color-mix(in oklab, var(--text-primary) 6%, transparent)" : "transparent"),
        border: `1px solid ${active ? "color-mix(in oklab, var(--text-primary) 30%, transparent)" : "var(--border-edge)"}`,
        borderRadius: 6,
        color: active || hover ? "var(--text-primary)" : "var(--text-secondary)",
        // Inter at 12, medium: the toolbar is navigation, not code
        // (2026-09-24 look pass; it was 11px bold monospace).
        fontSize: "var(--fs-12)",
        fontFamily: "var(--font-ui)",
        fontWeight: 500,
        letterSpacing: "0.01em",
        padding: "4px 12px",
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.4 : 1,
        transition: "all 0.12s",
      }}
    >
      {children}
    </button>
  );
}


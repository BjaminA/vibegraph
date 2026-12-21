// The one tooltip (see tip.ts for the `data-tip` attributes). Mounted once,
// beside App (index.tsx). It listens on the document, so a surface opts in by
// adding an attribute: no wrapper element, no per-component state, and every
// tip looks the same because one stylesheet (styles/tooltip.css) draws it.
//
// Shown after a short wait on hover, at once on keyboard focus, and at once
// when another tip closed a moment ago (moving along the toolbar reads each
// button without waiting again). Hidden on leave, blur, Escape, a press,
// scroll and resize. While shown, the target is described by it
// (aria-describedby), so a screen reader reads the same words.

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { codeRuns, placeTip, readTip, type TipContent } from "./tip";

const SHOW_AFTER_MS = 400;
const WARM_MS = 500;
const TIP_ID = "vg-tip";

interface Shown { el: HTMLElement; content: TipContent; tone: string | null }

function tipFrom(el: HTMLElement): Shown | null {
  const text = el.getAttribute("data-tip");
  if (!text) return null;
  return { el, content: readTip(text, el.getAttribute("data-tip-title")), tone: el.getAttribute("data-tip-tone") };
}

export function TipLayer() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; side: string } | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    let current: HTMLElement | null = null;
    let closedAt = 0;
    let pressed: HTMLElement | null = null;

    const hide = () => {
      window.clearTimeout(timer);
      if (current) closedAt = Date.now();
      current = null;
      setShown(null);
    };
    const show = (el: HTMLElement, now: boolean) => {
      window.clearTimeout(timer);
      current = el;
      const open = () => { if (current === el && el.isConnected) setShown(tipFrom(el)); };
      if (now || Date.now() - closedAt < WARM_MS) open();
      else { setShown(null); timer = window.setTimeout(open, SHOW_AFTER_MS); }
    };
    const tipTarget = (t: EventTarget | null) =>
      t instanceof Element ? (t.closest("[data-tip]") as HTMLElement | null) : null;

    const onOver = (e: PointerEvent) => {
      const el = tipTarget(e.target);
      if (el === current) return;
      if (!el) { hide(); return; }
      if (el === pressed) return; // pressed and not yet left: stay quiet
      show(el, false);
    };
    const onOut = (e: PointerEvent) => {
      const from = tipTarget(e.target);
      if (!from) return;
      const to = e.relatedTarget instanceof Node ? e.relatedTarget : null;
      if (to && from.contains(to)) return;
      if (from === pressed) pressed = null;
      if (from === current) hide();
    };
    const onFocus = (e: FocusEvent) => {
      const el = tipTarget(e.target);
      if (el && el === e.target && el.matches(":focus-visible")) show(el, true);
    };
    const onBlur = (e: FocusEvent) => { if (tipTarget(e.target) === current) hide(); };
    // A press is not a move along the bar: what slides under the pointer next
    // (a dismissed chip's neighbour) waits the usual time.
    const onDown = (e: PointerEvent) => { pressed = tipTarget(e.target); hide(); closedAt = 0; };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);

  // The target says it is described by the tip while the tip is up.
  useEffect(() => {
    if (!shown) return;
    const el = shown.el;
    const before = el.getAttribute("aria-describedby");
    el.setAttribute("aria-describedby", before ? `${before} ${TIP_ID}` : TIP_ID);
    return () => {
      if (before) el.setAttribute("aria-describedby", before);
      else el.removeAttribute("aria-describedby");
    };
  }, [shown]);

  // Measured before paint, so it never shows in the wrong place first.
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!shown || !tip) { setPos(null); return; }
    const r = shown.el.getBoundingClientRect();
    setPos(placeTip(
      { left: r.left, top: r.top, width: r.width, height: r.height },
      { width: tip.offsetWidth, height: tip.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    ));
  }, [shown]);

  if (!shown) return null;
  const { title, lines } = shown.content;
  return (
    <div ref={tipRef} id={TIP_ID} role="tooltip" className="vg-tip"
      data-tip-side={pos?.side} data-tip-tone={shown.tone ?? undefined}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}>
      {title && <div className="vg-tip-title">{title}</div>}
      {lines.map((line, i) => (
        <div key={i} className="vg-tip-line">
          {codeRuns(line).map((run, j) => run.code
            ? <code key={j} className="vg-tip-code">{run.text}</code>
            : <React.Fragment key={j}>{run.text}</React.Fragment>)}
        </div>
      ))}
    </div>
  );
}

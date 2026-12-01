// A DEEP LINK INTO THE VIEWER (2026-10-26, /vibegraph-control). The page read
// nothing from its URL, so a link could not open a thread, a panel or a lens,
// and the only push from outside (set-selection) selected a node. Three ways
// in, one grammar (src/shared/go_target.ts), routed through the handlers the
// chips already use (useFocusRouter.ts):
//   - the URL's fragment when the page loads, and when it changes (#go=…);
//   - the server's `navigate` message (POST /vg-navigate, MCP vibegraph_show);
//   - a `vg-go` event from anywhere in the page.
// A target waits for the first project envelope, which picks the start view:
// applied before it, the start view would replace it. A thread waits until the
// entry points have arrived.

import { useEffect, useRef, useState } from "react";
import { bridge, type ExtensionMessage } from "../types";
import { parseGoHash, validateGoTarget, type GoTarget } from "../../shared/go_target";
import type { PanelId } from "./panels";

export const GO_EVENT = "vg-go";

export interface GoHandlers {
  entryPointIds: () => string[];
  files: () => string[];
  openThread: (entryPointId: string) => void;
  openSheet: (id: PanelId) => void;
  focusMap: (archId?: string, lens?: string) => void;
  /** 2026-10-27: a roadmap stage's boxes, lit on the map */
  focusStage: (id: string) => void;
  openRule: (id: string) => void;
  openBrief: () => void;
  selectFile: (file: string) => void;
}

/** Route one target; false when it must wait (its thread or file has not arrived). */
function route(t: GoTarget, h: GoHandlers): boolean {
  switch (t.go) {
    case "thread": if (!h.entryPointIds().includes(t.id)) return false; h.openThread(t.id); return true;
    case "sheet": h.openSheet(t.id); return true;
    case "map": h.focusMap(t.box, t.lens); return true;
    case "stage": h.focusStage(t.id); return true;
    case "rule": h.openRule(t.id); return true;
    case "brief": h.openBrief(); return true;
    case "file": if (!h.files().includes(t.path)) return false; h.selectFile(t.path); return true;
  }
}

export function useGoLinks(h: GoHandlers): void {
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<{ t: GoTarget; n: number } | null>(() => {
    const t = typeof location === "undefined" ? null : parseGoHash(location.hash);
    return t ? { t, n: 0 } : null;
  });
  const n = useRef(0);
  useEffect(() => {
    const want = (t: GoTarget | null) => { if (t) setPending({ t, n: ++n.current }); };
    const onHash = () => want(parseGoHash(location.hash));
    const onGo = (e: Event) => { const r = validateGoTarget((e as CustomEvent).detail); want("target" in r ? r.target : null); };
    const onMsg = (msg: ExtensionMessage) => {
      if (msg.type === "project-update") setReady(true);
      if (msg.type === "navigate") { const r = validateGoTarget(msg.payload); want("target" in r ? r.target : null); }
    };
    window.addEventListener("hashchange", onHash);
    document.addEventListener(GO_EVENT, onGo);
    bridge.onMessage(onMsg);
    return () => { window.removeEventListener("hashchange", onHash); document.removeEventListener(GO_EVENT, onGo); bridge.removeListener(onMsg); };
  }, []);
  // `h` changes when the entry points arrive: a waiting thread is tried again then
  useEffect(() => {
    if (!ready || !pending) return;
    if (route(pending.t, h)) setPending(null);
  }, [ready, pending, h]);
}

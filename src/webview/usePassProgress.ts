// What a full pass is doing, after boot too (2026-10-26, from field use: a pass
// started by an edit or a restart ran for minutes with only "re-linking…" to
// show for it). The server sends the phase as each one starts (pass_progress.ts)
// and null when the pass ends; the boot screen showed it and then nothing did.

import { useEffect, useState } from "react";
import { bridge, type ExtensionMessage } from "./types";

export function usePassProgress(): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const onMsg = (m: ExtensionMessage) => {
      const msg = m as unknown as { type: string; payload?: { text?: string | null } };
      if (msg.type === "pass-progress") setText(msg.payload?.text || null);
    };
    bridge.onMessage(onMsg);
    return () => bridge.removeListener(onMsg);
  }, []);
  return text;
}

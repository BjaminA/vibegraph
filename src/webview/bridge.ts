// The WebSocket bridge to the server (moved out of types.ts 2026-10-23, which
// re-exports it). The socket reconnects by itself, to whatever server holds the
// port now, so each connection opens with a hello naming its project
// (src/server/server_hello.ts): another project reloads the page, since every
// panel's state belongs to the project the page was loaded for; the same
// project resumes, and the panels that asked once ask again (onReconnect).

import type { ExtensionMessage, WebviewMessage } from "./types";

class WsBridge {
  private ws: WebSocket | null = null;
  private listeners: Array<(msg: ExtensionMessage) => void> = [];
  private queue: string[] = [];
  /** the project the first hello named; whether a socket has opened before;
   *  whether a reconnect still waits for its hello */
  private project: string | null = null;
  private opened = false;
  private awaitingHello = false;
  private reconnects = new Set<() => void>();

  constructor() {
    this.connect();
  }

  private connect() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}`);
    this.ws = ws;
    ws.onopen = () => {
      if (!this.opened) { this.opened = true; this.flush(); return; }
      // a reconnect: what was posted while away is held until the hello says
      // which project answered; a server that sends none is taken as the same
      // after a moment
      this.awaitingHello = true;
      setTimeout(() => { if (this.awaitingHello && this.ws === ws) this.resumed(); }, 3000);
    };
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as ExtensionMessage;
        if ((msg as { type: string }).type === "server-hello" && this.hello((msg as unknown as { payload?: { project?: unknown } }).payload?.project)) return;
        for (const fn of this.listeners) fn(msg);
      } catch {}
    };
    ws.onclose = () => setTimeout(() => this.connect(), 1000);
  }

  /** True when the page is reloading: another project answered. */
  private hello(project: unknown): boolean {
    if (typeof project !== "string") return false;
    if (this.project !== null && this.project !== project) {
      console.info(`[VibeGraph] this server serves ${project}, not ${this.project}: reloading`);
      this.queue = [];
      location.reload();
      return true;
    }
    this.project = project;
    if (this.awaitingHello) this.resumed();
    return false;
  }

  private resumed() {
    this.awaitingHello = false;
    this.flush();
    for (const fn of [...this.reconnects]) fn();
  }

  private flush() {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    for (const msg of this.queue) this.ws.send(msg);
    this.queue = [];
  }

  postMessage(msg: WebviewMessage) {
    const data = JSON.stringify(msg);
    if (this.ws && this.ws.readyState === WebSocket.OPEN && !this.awaitingHello) {
      this.ws.send(data);
    } else {
      this.queue.push(data);
    }
  }

  /** Called after each reconnect to the same project: a reply the server sent
   *  to the old socket never arrives, and what it holds may have moved while
   *  the page was away. Ask again; forget what waited on a reply. */
  onReconnect(fn: () => void): () => void {
    this.reconnects.add(fn);
    return () => { this.reconnects.delete(fn); };
  }

  onMessage(fn: (msg: ExtensionMessage) => void) {
    this.listeners.push(fn);
  }

  removeListener(fn: (msg: ExtensionMessage) => void) {
    this.listeners = this.listeners.filter((l) => l !== fn);
  }
}

export const bridge = new WsBridge();

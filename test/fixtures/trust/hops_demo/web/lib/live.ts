// A browser-side feed. Neither `listen` here is a server.
type Handler = (msg: string) => void;
const handlers: Handler[] = [];

export function listen(h: Handler): void {
  handlers.push(h);
}

function makeBus() {
  return { listen: (event: string, h: Handler) => handlers.push(h), event: "" };
}

export function startFeed(): void {
  listen((m) => console.log(m));
  const bus = makeBus();
  bus.listen("ready", (m) => console.log(m));
}

import type { Session, SessionStore } from "./store.ts";

export class InMemorySessionStore implements SessionStore {
  private readonly byId = new Map<string, Session>();

  constructor(initial: Iterable<Session> = []) {
    for (const session of initial) this.byId.set(session.id, session);
  }

  async list(): Promise<Session[]> {
    return [...this.byId.values()].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
    );
  }

  async get(id: string): Promise<Session | undefined> {
    return this.byId.get(id);
  }

  async add(session: Session): Promise<void> {
    if (this.byId.has(session.id)) throw new Error(`session ${session.id} already exists`);
    this.byId.set(session.id, session);
  }

  async remove(id: string): Promise<boolean> {
    return this.byId.delete(id);
  }
}

export interface Session {
  readonly id: string;
  readonly user: string;
  readonly createdAt: Date;
}

/**
 * Where admin sessions live. The in-memory store backs tests and local runs;
 * a deployment supplies its own implementation.
 */
export interface SessionStore {
  /** Every session, oldest first. */
  list(): Promise<Session[]>;
  get(id: string): Promise<Session | undefined>;
  add(session: Session): Promise<void>;
  /** False when there was no such session. */
  remove(id: string): Promise<boolean>;
}

export interface AdminServices {
  readonly sessions: SessionStore;
}

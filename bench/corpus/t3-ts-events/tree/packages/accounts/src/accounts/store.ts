import type { Clock, IdSource, Logger } from "../../../core/src/index.ts";

export interface Account {
  id: string;
  email: string;
  name: string;
  status: "active" | "closed";
  openedAt: Date;
  closedAt?: Date;
}

/** Accounts by id. A store hands out copies: a change is kept only once it is saved. */
export interface AccountStore {
  get(id: string): Promise<Account | undefined>;
  findByEmail(email: string): Promise<Account | undefined>;
  save(account: Account): Promise<void>;
}

export interface AccountDeps {
  accounts: AccountStore;
  clock: Clock;
  ids: IdSource;
  logger: Logger;
}

export class InMemoryAccountStore implements AccountStore {
  private readonly byId = new Map<string, Account>();

  async get(id: string): Promise<Account | undefined> {
    const account = this.byId.get(id);
    return account && structuredClone(account);
  }

  async findByEmail(email: string): Promise<Account | undefined> {
    const account = [...this.byId.values()].find((a) => a.email === email);
    return account && structuredClone(account);
  }

  async save(account: Account): Promise<void> {
    this.byId.set(account.id, structuredClone(account));
  }
}

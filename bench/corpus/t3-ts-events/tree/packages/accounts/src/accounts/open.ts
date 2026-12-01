import { ConflictError, emit, NotFoundError, ValidationError } from "../../../core/src/index.ts";
import { normaliseEmail } from "./email.ts";
import type { Account, AccountDeps } from "./store.ts";

export async function openAccount(deps: AccountDeps, input: { email: string; name: string }): Promise<Account> {
  const email = normaliseEmail(input.email);
  const name = input.name.trim();
  if (!name) throw new ValidationError("an account needs a name");
  if (await deps.accounts.findByEmail(email)) throw new ConflictError(`${email} already has an account`);
  const account: Account = { id: deps.ids.next("acct"), email, name, status: "active", openedAt: deps.clock.now() };
  await deps.accounts.save(account);
  deps.logger.info("account opened", { accountId: account.id });
  emit("account.opened", { accountId: account.id, email });
  return account;
}

export async function closeAccount(deps: AccountDeps, accountId: string): Promise<Account> {
  const account = await deps.accounts.get(accountId);
  if (!account) throw new NotFoundError("account", accountId);
  if (account.status === "closed") return account;
  account.status = "closed";
  account.closedAt = deps.clock.now();
  await deps.accounts.save(account);
  deps.logger.info("account closed", { accountId });
  emit("account.closed", { accountId });
  return account;
}

import { ConflictError, emit, NotFoundError, ValidationError } from "../../../core/src/index.ts";
import type { Account, AccountDeps } from "./store.ts";

/** The one spelling of an address the store keeps and compares. */
export function normaliseEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ValidationError(`not an email address: ${raw}`);
  return email;
}

export async function changeEmail(deps: AccountDeps, accountId: string, raw: string): Promise<Account> {
  const email = normaliseEmail(raw);
  const account = await deps.accounts.get(accountId);
  if (!account) throw new NotFoundError("account", accountId);
  if (account.status !== "active") throw new ConflictError(`account ${accountId} is ${account.status}`);
  const holder = await deps.accounts.findByEmail(email);
  if (holder && holder.id !== accountId) throw new ConflictError(`${email} belongs to another account`);
  const previous = account.email;
  account.email = email;
  await deps.accounts.save(account);
  deps.logger.info("email changed", { accountId });
  emit("account.email_changed", { accountId, previous, email });
  return account;
}

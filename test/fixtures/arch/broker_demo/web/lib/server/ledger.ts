import "server-only";
import { StoreClient } from "@acme/relay-store";

// The same service's store client: it reads a balance, and hands no command.
export async function balance(id: string) {
  const store = new StoreClient();
  return store.read(`balances/${id}`);
}

// Another name from the same package: not what the sign-in rule is about.
import { createStore } from "@acme/util";

export async function provision(id: string) {
  return createStore(id);
}

// A second way to check a code: what the sign-in rule exists to catch.
import { checkCode } from "@acme/util";

export async function quickCheck(email: string, code: string) {
  return checkCode(email, code);
}

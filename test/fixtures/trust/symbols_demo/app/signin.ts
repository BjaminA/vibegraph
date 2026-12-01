import { requestCode, checkCode } from "@acme/util";

export async function signIn(email: string, code?: string) {
  return code ? checkCode(email, code) : requestCode(email);
}

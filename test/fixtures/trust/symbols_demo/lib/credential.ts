import { requestCode as ask } from "@acme/util";

export async function resend(email: string) {
  return ask(email);
}

import { requestCode } from "@acme/util";
import { Client } from "@acme/client";

export function init(email: string) {
  requestCode(email);
  return new Client();
}

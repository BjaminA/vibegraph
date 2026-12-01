import { REGISTER_BASE } from "../lib/endpoints";
import { fetchWithKey } from "../lib/http";

/** One company's record. */
export async function company(id: string) {
  return fetchWithKey(`${REGISTER_BASE}/company/${id}`);
}

import { fetchWithKey } from "../lib/http";

const BASE = "https://api.charities.example.org/register";

/** One charity's record. */
export async function lookup(id: string) {
  const url = `${BASE}/charity/${encodeURIComponent(id)}`;
  return fetchWithKey(url);
}

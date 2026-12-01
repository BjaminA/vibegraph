/** A web search; tests hand in their own fetch. */
export async function search(q: string, fetchImpl: typeof fetch = fetch) {
  const r = await fetchImpl(`https://search.example.net/?q=${encodeURIComponent(q)}`);
  return r.text();
}

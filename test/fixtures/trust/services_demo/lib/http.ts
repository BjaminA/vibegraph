/** Every outbound call goes through here, with the API key. */
export async function fetchWithKey(url: string) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${process.env.API_KEY ?? ""}` } });
  return r.json();
}

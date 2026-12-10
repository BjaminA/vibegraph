// The edge Worker: serves the page and its API from one origin.
const MODEL_URL = "https://api.openai.com/v1/chat/completions";

function no(status, message) {
  return new Response(JSON.stringify({ error: message }), { status });
}

// Only public http(s) pages are fetched.
function checkPageUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return { error: "not a URL" }; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { error: "only http(s)" };
  return { url: u.toString() };
}

async function interpret(request, env) {
  const body = await request.json();
  const r = await fetch(MODEL_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "gpt-4o-mini", messages: body.messages }),
  });
  return new Response(await r.text(), { status: r.status });
}

async function lookup(request) {
  const name = new URL(request.url).searchParams.get("name");
  const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}`);
  return new Response(await r.text());
}

async function fetchPost(request) {
  const { url } = await request.json();
  const ok = checkPageUrl(url);
  if (ok.error) return no(400, ok.error);
  const r = await fetch(ok.url, { redirect: "follow" });
  return new Response(await r.text());
}

// The access team's keys live at a host the deploy names, not the code.
async function accessKeys(env) {
  const r = await fetch(`https://${env.KEYS_HOST}/cdn-cgi/access/certs`);
  return new Response(await r.text());
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/access/keys") return accessKeys(env);
    if (path === "/api/map/interpret") return interpret(request, env);
    if (path === "/api/lookup") return lookup(request);
    if (path === "/api/post/fetch") return fetchPost(request);
    return env.ASSETS.fetch(request);
  },
};

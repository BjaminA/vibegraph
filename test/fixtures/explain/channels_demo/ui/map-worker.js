// The browser's background worker: asks the site's own API, same origin.
const SITE = new URL("../", import.meta.url);

async function ask(path, body) {
  const r = await fetch(new URL(path, SITE), { method: "POST", credentials: "same-origin", body: JSON.stringify(body) });
  return r.json();
}

self.onmessage = async (ev) => {
  const out = await ask("api/map/interpret", { messages: ev.data.messages });
  self.postMessage(out);
};

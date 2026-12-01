// Parses the text the page posts, off the page's thread.
const ready = Promise.resolve(true);
ready.then(() => postMessage({ ready: true }));

onmessage = async ({ data }) => {
  const res = await fetch("/api/parse", { method: "POST", body: data.text });
  postMessage({ id: data.id, out: await res.json() });
};

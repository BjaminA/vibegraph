// Copyright the demo authors.
// The text reader, off the page's thread: it parses what the page posts and
// answers with the words it found. Nothing leaves the browser.
const HOME = "/site/";

onmessage = ({ data }) => {
  postMessage({ id: data.id, root: `${HOME}words`, words: data.text.split(" ") });
};

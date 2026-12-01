// A destructured require binds the names it lists.
const { readFile } = require("node:fs/promises");

async function load(p) {
  return readFile(p, "utf8");
}

module.exports = { load };

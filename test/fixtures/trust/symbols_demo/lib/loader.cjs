// The whole module under one name: it may use any of its functions.
const util = require("@acme/util");

module.exports.load = (id) => util.createStore(id);

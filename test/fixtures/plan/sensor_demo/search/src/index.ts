// The search service: answers catalogue queries.
import { createServer } from "node:http";

const server = createServer((req, res) => {
  res.end(JSON.stringify({ hits: [], q: req.url ?? "" }));
});

server.listen(4200);

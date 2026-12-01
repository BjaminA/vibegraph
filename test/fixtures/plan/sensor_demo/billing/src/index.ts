// The billing service: issues invoices.
import { createServer } from "node:http";

const server = createServer((req, res) => {
  res.end(JSON.stringify({ invoice: req.url ?? "" }));
});

server.listen(4100);

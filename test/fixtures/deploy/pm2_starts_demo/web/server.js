const http = require("http");

http.createServer((req, res) => res.end("ok")).listen(Number(process.env.PORT || 3000), "127.0.0.1");

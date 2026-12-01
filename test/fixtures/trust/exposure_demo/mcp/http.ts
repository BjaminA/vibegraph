// An MCP server's HTTP transport: the code's default host is every
// interface, CORS is open, and nothing checks who calls.
import express from "express";
import cors from "cors";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { server } from "./tools";

const app = express();
app.use(cors());
app.use(express.json());

const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
await server.connect(transport);

app.post("/mcp", async (req, res) => {
  await transport.handleRequest(req, res, req.body);
});

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT ?? 3542);
app.listen(PORT, HOST);

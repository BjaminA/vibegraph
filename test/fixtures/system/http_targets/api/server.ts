// The service the client and the ops script call: one route to read, one to write.
import express from "express";

const app = express();
app.get("/api/items", listItems);
app.post("/api/orders", createOrder);

export function listItems(_req: unknown, res: { json: (v: unknown) => void }) {
  res.json([]);
}

export function createOrder(_req: unknown, res: { json: (v: unknown) => void }) {
  res.json({ ok: true });
}

app.listen(3000);

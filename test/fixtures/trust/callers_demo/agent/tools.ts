// Tools for a model, in two spellings: an AI SDK tool's `execute`, and a
// hand-rolled loop over a chat completion's tool calls.
import { tool } from "ai";
import { execSync } from "node:child_process";
import { pool } from "../db/pool";

export const lookupOrder = tool({
  description: "look an order up",
  execute: async ({ orderId }) => pool.query("SELECT * FROM orders WHERE id = " + orderId),
});

export function runToolCall(call: { function: { name: string; arguments: string } }) {
  const args = JSON.parse(call.function.arguments);
  return execSync("archive " + args.path);
}

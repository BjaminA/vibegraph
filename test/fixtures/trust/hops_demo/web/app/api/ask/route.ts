import { rateLimit } from "../../../lib/limits";

/** Ask the model: limited per address, open to anyone. */
export async function POST(req: Request) {
  await rateLimit(req);
  const { question } = await req.json();
  const r = await fetch("https://models.example.org/v1/answer", { method: "POST", body: JSON.stringify({ question }) });
  return Response.json(await r.json());
}

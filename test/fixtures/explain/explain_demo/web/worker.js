// The edge worker: turns a plain-language query into map filters.
const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

async function interpret(request, env) {
  const { query } = await request.json();
  const body = {
    model: env.OPENAI_MODEL,
    messages: [{ role: "user", content: String(query).slice(0, 300) }],
    tools: [{ type: "function", function: { name: "set_map_filters", parameters: { type: "object" } } }],
    tool_choice: { type: "function", function: { name: "set_map_filters" } },
  };
  const res = await fetch(OPENAI_URL, {
    method: "POST", body: JSON.stringify(body),
    headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
  });
  const data = await res.json();
  return JSON.parse(data.choices[0].message.tool_calls[0].function.arguments);
}

export default {
  async fetch(request, env) {
    return Response.json(await interpret(request, env));
  },
};

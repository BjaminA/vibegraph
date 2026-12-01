#!/usr/bin/env node
// Loads its model client at run time, as a script that must start without it does.
const { OpenAI, APIError: Failure } = await import("openai");
// a project file and a computed path: loads, never a package and never a hop
const plugins = await import("./plugins.mjs");
const extra = await import(process.env.EXTRA_MODULE ?? "./plugins.mjs");

async function main() {
  const ai = new OpenAI();
  try {
    const reply = await ai.chat.completions.create({ model: "m", messages: [] });
    console.log(reply, plugins.name, extra.name);
  } catch (e) {
    if (e instanceof Failure) process.exit(1);
    throw e;
  }
}

await main();

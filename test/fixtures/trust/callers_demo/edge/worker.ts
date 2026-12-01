// A Worker: `fetch` gets a client's request; `scheduled` gets only the
// platform's own cron tick, a trusted caller.
interface Env { DB: { prepare(sql: string): { all(): Promise<unknown> } } }

export default {
  async fetch(request: Request, env: Env) {
    const country = request.cf?.country;
    return Response.json(await env.DB.prepare(`SELECT * FROM visits WHERE country = '${country}'`).all());
  },
  async scheduled(event: { cron: string }, env: Env) {
    await env.DB.prepare(`DELETE FROM visits WHERE note = '${event.cron}'`).all();
  },
};

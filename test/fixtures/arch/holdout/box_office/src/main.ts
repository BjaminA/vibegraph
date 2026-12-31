import Fastify from "fastify";
import { publicApi } from "./api";
import { settings } from "./settings";
import { staffApi } from "./staff-api";

const app = Fastify({ logger: true });

app.register(publicApi);
app.register(staffApi, { prefix: "/staff" });
app.get("/up", async () => ({ ok: true }));

await app.listen({ port: settings.port, host: "0.0.0.0" });

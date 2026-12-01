import { execSync } from "node:child_process";
import { requireUser } from "../../../lib/auth";

const SAFE_NAME = /^[a-z0-9_-]+$/;

function pathsFor(name: string): string[] {
  return [`/srv/files/${name}.txt`, `/srv/files/${name}.md`];
}

/** Sizes of a user's files: the name is checked, then each path is built from it. */
export async function GET(req: Request) {
  await requireUser(req);
  const name = new URL(req.url).searchParams.get("name") ?? "";
  if (!SAFE_NAME.test(name)) return new Response("bad name", { status: 400 });
  const out: string[] = [];
  for (const p of pathsFor(name)) {
    const size = execSync(`wc -c ${p}`);
    out.push(String(size));
  }
  return Response.json(out);
}

import { run } from "../../lib/relay";

/** Hands the service `bash`, with the script as bash's argument. */
export default async function AdminPage() {
  const out = await run("bash", ["scripts/cleanup.sh"]);
  return <pre>{String(out)}</pre>;
}

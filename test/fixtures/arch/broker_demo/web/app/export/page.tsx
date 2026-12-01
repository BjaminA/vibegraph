import { run } from "../../lib/relay";

/** A paid export, through the metered tier. */
export default async function ExportPage() {
  const out = await run("tool-metered", ["export"]);
  return <pre>{String(out)}</pre>;
}

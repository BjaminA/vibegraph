import { run } from "../../lib/relay";

/** A free report, through the public tier. */
export default async function ReportPage() {
  const out = await run("tool-public", ["report"]);
  return <pre>{String(out)}</pre>;
}

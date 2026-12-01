import { runJob } from "../../../lib/relay";

/** A page anyone can open: it asks the relay to run a backend script. */
export default async function ReportPage({ params }: { params: { name: string } }) {
  const out = await runJob("jobs/export.sh", params.name);
  return <pre>{out}</pre>;
}

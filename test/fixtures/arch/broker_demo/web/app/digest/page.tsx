import { send } from "../../lib/relay";
import { buildCommand } from "../../lib/commands";
import { isRefreshable } from "../../lib/freshness";

const DIGEST_SCRIPT = process.env.DIGEST_SCRIPT ?? "scripts/digest.sh";

/** The weekly digest: its command is built by lib/commands.ts. */
export default async function DigestPage() {
  const out = await send(buildCommand("digest", [DIGEST_SCRIPT]));
  return <pre data-refreshable={isRefreshable(DIGEST_SCRIPT)}>{String(out)}</pre>;
}

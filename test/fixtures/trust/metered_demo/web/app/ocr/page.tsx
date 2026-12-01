import { run } from "../../lib/relay";

/** A signed-in user asks for OCR; the metered tier charges for it. */
export default async function OcrPage() {
  const out = await run("tool-metered", ["company", "accounts/run_ocr.sh"]);
  return <pre>{String(out)}</pre>;
}

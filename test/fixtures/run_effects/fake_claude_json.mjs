#!/usr/bin/env node
/**
 * Stub `claude -p --output-format json` for the M-RUN SM2.b synthesizer
 * unit test (test/synth_args.test.mjs). The real CLI emits a JSON envelope
 * whose `.result` is the model's reply TEXT; the model's own JSON therefore
 * sits as a string inside `.result`. This stub reproduces that shape
 * deterministically:
 *
 *  - prints {"result": <FAKE_SYNTH_RESPONSE>} and exits 0;
 *  - FAKE_SYNTH_RESPONSE defaults to '{"args":{}}';
 *  - FAKE_EXIT (if set) → exit with that code (no stdout) to test the
 *    non-zero-exit decline path.
 *
 * Automated tests never spawn the real `claude` (auth/cost — M10R.7).
 */
// FAKE_PROMPT_CAPTURE (optional): append the received prompt (the last argv)
// to this file so tests can assert what context actually reached the model.
if (process.env.FAKE_PROMPT_CAPTURE) {
  const { appendFileSync } = await import("node:fs");
  appendFileSync(process.env.FAKE_PROMPT_CAPTURE, process.argv[process.argv.length - 1] + "\n\x00\n");
}
// FAKE_DELAY_MS (optional, 2026-11-03): answer after this long, so a test can
// see the page's pending state while the call is in flight.
if (process.env.FAKE_DELAY_MS) await new Promise((r) => setTimeout(r, Number(process.env.FAKE_DELAY_MS)));
const exitCode = process.env.FAKE_EXIT ? Number(process.env.FAKE_EXIT) : 0;
if (exitCode !== 0) {
  process.stderr.write("fake synth failure\n");
  process.exit(exitCode);
}
// FAKE_IS_ERROR (optional): answer the way the real CLI does when it cannot
// run at all (an expired login says "Failed to authenticate: OAuth session
// expired…"): an is_error envelope on stdout and a non-zero exit.
if (process.env.FAKE_IS_ERROR) {
  process.stdout.write(JSON.stringify({ result: process.env.FAKE_IS_ERROR, is_error: true, session_id: "fake" }));
  process.exit(1);
}
const modelText = process.env.FAKE_SYNTH_RESPONSE ?? '{"args":{}}';
process.stdout.write(JSON.stringify({ result: modelText, is_error: false, session_id: "fake" }));
process.exit(0);

#!/usr/bin/env node
// Stub `claude -p` that answers nothing for a minute: a model call still
// running when its server is stopped (test/e2e/brief-reconnect.spec.ts).
setTimeout(() => {
  process.stdout.write(JSON.stringify({ result: "", is_error: false, session_id: "fake-slow" }));
  process.exit(0);
}, 60_000);

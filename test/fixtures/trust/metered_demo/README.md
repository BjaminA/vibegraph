# metered_demo

A made-up project for `test:runs-through`: paid work must pass the meter.

- `bin/tool` is the dispatcher. It is installed as `tool-public` and
  `tool-metered`, lists the paid scripts in `METERED`, and runs every script
  through `orchestrators/company.sh`.
- `web/app/ocr/page.tsx` asks for OCR by naming `tool-metered` and the
  script: the meter is on its way.
- `mcp/src/server.ts` runs the orchestrator itself for the same script: a
  second path to paid work that skips the meter.
- `scripts/accounts/list.sh` is free; the MCP server runs it directly too.

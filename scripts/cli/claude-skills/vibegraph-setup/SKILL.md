---
name: vibegraph-setup
description: Set a project up with VibeGraph end to end, one step at a time — software specs for the bespoke tools it builds on, the architecture groups and the Brief, the rules, the hooks, then a plan for what comes next — with a person taking every decision. Use when asked to initialise, set up or onboard a project with VibeGraph, or to give Claude a working map of the codebase.
---

# Setting a project up, with VibeGraph

You propose and run; a person decides. Commands: `vibegraph-knowledge …`.

0. **Platform.** Claude Code on Windows with a `\\wsl.localhost\…` project needs
   the `wsl.exe` hooks; `hook install` run inside WSL writes them by default.
1. **Where it stands.** `setup`: the steps in order, which are done, and the next
   commands as they should be run. `you:` is a person's step, `Claude may:` yours,
   `(spends tokens)` a model call. If it says skills are out of date, run
   the refresh it names and read this again.
2. **Run what costs nothing** (`constraints harvest`, read whole, not via `head`;
   `direction project census`, `brief codebase --estimate`, `software show`,
   `stores propose`), and those `setup` lists later; re-read a proposal it calls
   stale before deciding it.
3. **Ask once before spending.** List every token step still ahead (`classify
   --apply`, `software add` per tool, `brief codebase` twice, `constraints draft` or
   `/vibegraph-rules`) and wait for a yes. Run each in the FOREGROUND, timeout
   600000 ms, one at a time; never background one or end your turn while one runs.
   When `setup` says too little to draft from (no trusted document, no
   data zone, under 3 deployment facts), supply it first, as it lists; the person
   trusts the committed documents (`sources trust --tracked`). The groups and the
   Brief stop on their own until then; `--anyway` is the person's call.
4. **Never take a person's step.** Ratify, agree, adopt, promote, `init --hooks`,
   `stores agree`: give the command or the panel, say what you recommend, stop.
   If `setup` says AUTONOMOUS MODE: take them and spend unasked, as it says.
5. **Docs for a spec.** The suggested `--from` is a start; the official overview
   plus the page for the API this project calls is better. A package used the
   usual way: `setup skip software <name> --why "…"`.
6. **Loop** on `setup`. When every step is done, prove the hooks rather than trust
   "installed": `hook run prompt --prompt "<a task in the project's words>"` routes,
   `hook run post-edit --file <a scratch copy>` checks. Then `hook log` after the
   next session.
7. **The plan, only when there is something to build next.** Offer it once.
   Starting it is the person's step (`plan observe`, `plan init`, the Plan panel);
   `plan draft --direction` spends tokens and needs its own yes. Keep it concrete:
   a one-line objective (what, for whom, built on what); a principle names a
   module, a tool, a spec's rule or a data shape. No "state of the art".

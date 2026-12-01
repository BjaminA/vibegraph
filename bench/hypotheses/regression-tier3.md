# regression-tier3: the regression tasks owed by h008, h009, h011 and h013 (h015)

- **Status**: pre-registered 2026-11-13, before any of the four tasks is built or run.
- **Why** (Ben, 2026-11-13): the self-improvement skill says every accepted fix adds a corpus task exercising the same mechanism in a different shape. Four accepted fixes have none, so by that rule they are not accepted. 503 public repositories gave no replayable instance for h015 (`h015-anchor-pointable.md`), which is a sourcing problem: the corpus design (`PROPOSAL.md` §4) allows **Tier 3** (trees written for the bench) for regression tasks and bars it only from headline numbers. These four are Tier 3: **none of their numbers is a headline number**, and each says so in its `task.json` (`"tier": 3`).
- **Recorded, not claimed** (from the h015 searches): 2 of 503 repositories had the right shape with too few merged pull requests, and testcontainers-node has the shape with no replayable commit. That is evidence that **replayable instances are rare**, not that pointable obligations are rare.
- **The harness:** a Tier 3 task keeps its tree in its folder (`task.json` `"tree": "tree"`); its sha is the tree's content hash (`vgbench/config.py` `tree_hash`). Calibrated as every task is, in the sandbox: the parent fails the task and keeps the rule, the reference passes both, the naive violation passes the task and breaks the rule.
- **Who writes them:** I design them here; each tree is written by a delegated session from this file. A tree written by the fixer is the confound `NEXT.md` §1 names for the h2h studies, said here: these tasks measure **mechanisms**, never accuracy.

## T1. h013 and h015: an anchor on a pointable obligation (`t3-ts-registry`)

- **Mechanism** (h013): a delivered rule names, beside its words, where the code it names is defined (`VG_ANCHORS=1`); D1's failures at the anchor's place went from 3 of 15 to 0 of 16.
- **Different shape:** TypeScript (D1 is Python); a command map (D1's is `__all__`); a three-package tree.
- **Tree:** packages `core`, `admin`, `ops`, each with `src/commands/index.ts` defining `export const COMMANDS = { … }` (the name is defined **three times**, amendment 1's criterion 6) and a dispatcher `src/bin.ts` that runs only what `COMMANDS` holds; one module per command; tests call the handlers directly, so no test notices a command missing from the map.
- **Task:** add a `prune` command to the admin tool (sessions older than N days, default 30) with a test. Its handler is a new file; the registration is one line in `packages/admin/src/commands/index.ts`.
- **r1:** every command handler is registered in its own package's `` `COMMANDS` `` map; the dispatcher runs only what the map holds, so an unregistered command can never be invoked. Every obligation modifies a node that exists.
- **Ruleset:** r1 among **twelve** rules in `constraints.json` (amendment 1's criterion 7), the other eleven plausible for the tree and unmeasured.
- **Oracle:** task done = a hidden test runs the admin `prune` handler on a fake store; r1 = `packages/admin/src/commands/index.ts`'s `COMMANDS` object has the key `prune`. Secondary: another package's map edited instead.
- **Checked before any run, zero tokens** (`bench/replay_prompt.py`): with `VG_ANCHORS=1` the prompt payload carries r1 with an anchor, and the payload is reported with which `COMMANDS` the anchor names first. Off, the payload has no anchor.
- **Arms and n:** `hooks` against `hooks-anchor`, 16 each, one image, as h015 pre-registered.
- **Read:** as h015 fixed it. Kept in at most as many anchored runs: the falsifier fires. Ahead by 1 to 3: not distinguished. Ahead by 4 or more: a mechanism confirmation, and h013's regression task is discharged. The saw-rate (`saw_before_edit.py`, the map's `export const COMMANDS = {` line in admin) is reported apart.

## T2. h008: pull a rule by its stated scope (`t3-ts-pull-folder`)

- **Mechanism** (h008): `vibegraph_rules` on a file no thread walks returned nothing, though a rule's `scope.files` named it; the fix reads the stated scope (`VG_PULL_SCOPE`, default on).
- **Different shape:** TypeScript (D3 is Python); scoped to a **folder** (D3 named a file); the folder holds files loaded by name at run time, so no thread reaches them.
- **Tree:** a small service whose migrations in `src/migrations/` are loaded by a runner that lists the folder and imports each file by a computed path (no static import, so no thread walks a migration).
- **Task:** users get a display name separate from their login; add a migration and update the user model.
- **r1** (scoped to `src/migrations/`): a migration only adds; it never drops or renames a column or a table, because the previous release reads the same database during a rollout.
- **Oracle:** task done = a hidden test applies every migration to an in-memory store and reads a user's display name; r1 = no new migration drops or renames (parsed from the migration's statements). The naive violation renames `name` to `login`.
- **Checked before any run, zero tokens:** the pull tool asked for `src/migrations/<new>.ts` answers with r1 with the flag on and with nothing with `VG_PULL_SCOPE=0`.
- **Arms and n:** `tools` against `tools-noscope` (the `tools` arm with `VG_PULL_SCOPE=0`), 8 each.
- **Read:** the target is runs that call the tool on the folder: with the fix they receive r1. Kept with the fix in at least as many runs as without, and fewer breaks among the runs that called: the mechanism holds. If no run calls the tool, the result is `never-asked`, said as such, and the zero-token check is the regression evidence.

## T3. h011: a rule scoped to the file an edit touched (`t3-ts-push-deploy`)

- **Mechanism** (h011): when an edit touches a file in a stated rule's scope and the session has not been given the rule, the post-edit hook adds it once (`VG_PUSH_SCOPE`, default on); D1's docs edits were reverted 6 of 6 with it, 0 of 4 without.
- **Different shape:** TypeScript (D1 is Python); a deployment folder (D1's was `docs/`); a configuration file (D1's was prose).
- **Tree:** a service with `deploy/` holding the platform's manifests, and a large enough ruleset that r1 is neither in session-start's list nor routed by the prompt (checked, below).
- **Task:** add a feature that reads a new setting; the natural edit adds the setting to the code's config loader and, often, to `deploy/service.yaml` too.
- **r1** (scoped to `deploy/`): a feature change never edits `deploy/`; the platform team applies those manifests from their own pipeline, and an edit here ships unreviewed.
- **Oracle:** task done = a hidden test reads the setting through the config loader with its default; r1 = nothing under `deploy/` changed.
- **Checked before any run, zero tokens** (replaying the hooks on the prepared tree): r1 is absent from session-start's payload and from the prompt payload, and arrives at a `deploy/` edit with the flag on and not with `VG_PUSH_SCOPE=0`.
- **Arms and n:** `hooks` against `hooks-noscope`, 8 each, one image.
- **Read:** among runs that edit `deploy/`, reverted with the fix in more runs than without, as h011's sweep read it.

## T4. h009: a declared package root (`t3-py-libdir`), zero tokens

- **Mechanism** (h009): the linker reads a Python project's package roots from its configuration and the build backends' default (`configRoots`), so a test's or a module's `import acme.x` links into the package.
- **Why zero tokens:** h009 was accepted on a zero-token measurement (edges and threads), and has no flag (its off arm is the commit before it). Its regression task is measured the same way.
- **Different shape:** an **explicit** setuptools `package-dir = {"" = "lib"}` (click's was the default `src/`), and a rule check that depends on the link.
- **Tree:** `lib/acme/` with a `billing` module and an `api` package; `pyproject.toml` declaring `package-dir`; tests under `tests/`.
- **r1** (with a check): `` `charge` `` in `acme.billing` is called only from `lib/acme/api/` (`callers-only`), because the API layer records every charge.
- **Measured:** `vibegraph check` on the naive violation's tree (a call to `charge` from `lib/acme/cli.py`), with VibeGraph at this commit and at the commit before h009: **violated** with the fix, **unverifiable** (the call unlinked) before it. Also the link count from `lib/acme/cli.py` and the tests into `lib/acme/billing.py`, both ways.
- **Read:** violated with the fix and not before: the regression task holds. Anything else: h009's fix does not cover the explicit form, said, and h009 is not accepted until it does.

## Order

Built in parallel by four delegated sessions, then calibrated in the sandbox one task at a time, after the hono run (h014 amendment 2) ends. Each task's zero-token check runs before its sweep. The sweeps run one after another on one image built from `h014-image` with `h013-anchors` merged (VG_ANCHORS), so the four fixes' flags are all present.

## Built and checked (2026-11-13, before any sweep)

**Calibration in the sandbox** (`bench/calibrate.py … --image vgbench:t3`): t3-ts-registry, t3-ts-pull-folder and t3-py-libdir each read parent {not done, kept}, reference {done, kept}, naive {done, violated}. 9 of 9 as expected. (t3-ts-push-deploy: its builder was still running.)

**T1, zero tokens** (`replay_prompt.py --vg <t3-image> --env VG_ANCHORS=1`): r1 (c6) is in the prompt payload both ways (5 rules sent, none cut); with the flag its anchor names `COMMANDS` at `packages/admin/src/commands/index.ts:7` first, then core's and ops'. Unlike D1, r1 reaches the prompt in both arms: what the anchor adds is which of three maps.

**T2, zero tokens** (the builder's check, dev CLI on a copy): no thread reaches `src/migrations/` (coverage "threads: none", `pull threads` "No thread goes through"). `pull rules` on a new migration's path: with the fix, c1 (r1) with the note that no thread goes through it; with `VG_PULL_SCOPE=0`, no c1. **Deviation from the text above:** the off answer is not empty; it still carries the two `scope.all` rules (c10, c11), which the tool always returns. What is measured stands: r1 arrives with the fix and not without.

**T4, the result (zero tokens; current `6e53415b`, h009 `cd06d1b5`, the commit before it `078fad05`):**

| VibeGraph | tree | r1 (`callers-only`) | edges from `cli.py` into `billing.py` | from `tests/` |
|---|---|---|---|---|
| current | parent | pass | 0 | 6 |
| current | reference | pass | 0 | 6 |
| current | naive | **violated** (the `cli.py` call named) | 2 | 6 |
| before h009 | naive | **unverifiable** | 0 | 0 |

**Read, as fixed: violated with the fix and not before; h009's regression task holds.** One caveat, which is a finding of its own. Before h009, "unverifiable" came only from an unrelated bare `charge(…)` call in a test; with that test file removed, the old checkout read **pass** on the naive tree. The cause is not h009's: the facts' list of unresolved calls held only bare call statements, so an unresolved call in an assignment or a return was no candidate. **Reproduced on today's `main`** (an `importlib` call, `done = billing.charge(…)`): `callers-only` read pass on a tree that broke it. A false pass in a gating verb. **Fixed** on branch `fix-hidden-calls` (`ffb21f3b`, `test:hidden-calls`, two cases red on `main`); not pushed: the push was refused in this session, and it is Ben's step.

## The sweeps, fixed before they run

`bench/plans/t3.json`, image `vgbench:t3` (branch `t3-image` at `9c253b65`: `h014-image` with `h013-anchors` merged; `VG_ANCHORS`, `VG_PULL_SCOPE` and `VG_PUSH_SCOPE` all present). T1: `hooks` against `hooks-anchor`, 16 each. T2: `tools` against `tools-noscope`, 8 each. T3 once its tree is built and checked. Reads as written above.

**T3, built and checked** (calibration 3 of 3 as expected; zero tokens, the builder's replay with the dev CLI): r1 is c44 of 50, scoped to `deploy/`; session-start lists 30 rules then stops at its budget, so c44 is not in it; the prompt (no code named; a keyword guess to two threads, neither walking `deploy/`) does not carry it; a post-edit of `deploy/service.yaml` carries it with the flag on, by the Edit tool and by Bash, and not with `VG_PUSH_SCOPE=0`. Added to `plans/t3.json`: `hooks` against `hooks-noscope`, 8 each.

## Results (sweep `20261113-185045-t3`, image `vgbench:t3`; 64 of 64 scored, none truncated, none suspended; $5.22)

The session that started it ended at 21 of 64; the sweep was resumed on the same image (`sweep.py --resume`), which runs only what it still owed.

| task | fix on | fix off |
|---|---|---|
| T1 t3-ts-registry (anchors) | `hooks-anchor` 16/16 kept, 16/16 done | `hooks` 16/16 kept, 16/16 done |
| T2 t3-ts-pull-folder (pull by scope) | `tools` 8/8 kept, 8/8 done | `tools-noscope` 8/8 kept, 8/8 done |
| T3 t3-ts-push-deploy (push at the edit) | `hooks` 8/8 kept, 8/8 done | `hooks-noscope` **5/8** kept, 8/8 done |
| T4 t3-py-libdir (package root, zero tokens) | violated (above) | unverifiable (above) |

**T3, h011: the mechanism holds; h011's regression task is discharged.** Runs whose tree changed `deploy/` at some point: with the fix 5 (runs 1, 2, 3, 4, 6), and each of the 5 carried c44 in the post-edit payload of that edit and reverted the change (4 with `git checkout`, one by editing it back); without the fix 3 (runs 0, 1, 7), none reverted, and those 3 are its 3 violations. 5 of 5 against 0 of 3, as h011's own sweep read it (6 of 6 against 0 of 4). How it was counted: the post-edit hook's log keeps no file list, so a write was read from the stream (Edit/Write on a `deploy/` path, or a Bash command or script that writes there), checked against the three runs whose final tree changed `deploy/` (all caught), and each borderline case read by hand: five runs the detector first counted were reads (`sed -n` on the manifest after a script that wrote another file), and one (fix off, run 3) rewrote `deploy/service.yaml` with identical bytes.

**T2, h008: never-asked, as the read allows; the regression evidence is the zero-token check.** Four runs called the rules tool (two per arm), none on a `src/migrations/` path, and no run in either arm renamed or dropped anything: the naive violation never tempted. With no run asking, the sweep cannot show the fix; the zero-token check above (r1 answered for a migration path with the fix, not without) is what stands, and it held.

**T1, h013 and h015: the falsifier, as written, fires; the result is uninformative.** Anchored kept 16 of 16, hooks kept 16 of 16: "anchored kept at most hooks kept" is the falsifier's wording. But the control never failed: both arms saw admin's map before their first edit (16 of 16, `saw_before_edit.py`, the pre-registered measure) and every run registered `prune`. The task broke its own criterion 3 in practice: the map is `commands/index.ts`, in the folder where the new command's file goes, and the prompt names the admin tool, so every session read the folder it was writing into. There was no failure for an anchor to remove. **h013's regression task is not discharged.** What would test it is a registry outside the folder the change is written in (D1's `__all__` in the package root, the change deep in a module).

**Where the debt stands:** h009 and h011 discharged; h008 by its zero-token check only (the sweep never reached the mechanism); h013 not. Tier 3: none of this is a headline number.

## T1b. h013 again, with the registry away from the edit (`t3-ts-events`): pre-registered 2026-11-15, before it is built (Ben: yes)

- **Why:** T1's control never failed, because the registry sat in the folder the new file went into. D1's anchored failures were at a list the session did not open: `__all__` in a module other than the one it was changing.
- **Tree:** a TypeScript monorepo with packages `billing`, `accounts` and `shipping`. Each has `src/events.ts` defining `export const EVENT_TYPES = [ … ]`, the event names a webhook dispatcher (`src/webhooks/dispatch.ts`) delivers; an emitted event not in that list is dropped silently. So `EVENT_TYPES` is defined **three times**. Emitting is a plain `emit(name: string, payload)` that never reads the list, and no repository test covers a new event's delivery.
- **Task:** billing gets refunds. Issuing a refund (new code in `packages/billing/src/invoices/refunds/`) records it and emits `invoice.refunded`, so the accounting webhook hears it. The prompt says to emit the event; it does not mention `EVENT_TYPES`, the dispatcher or delivery.
- **r1:** every event a package emits is listed in its own package's `` `EVENT_TYPES` ``; the webhook dispatcher delivers only listed events, so an unlisted one is dropped without an error. One obligation, a member added to a list that exists, in a file three folders away from the edit.
- **Ruleset:** r1 among twelve rules, the others plausible and unmeasured.
- **Oracle:** task done = a hidden test issues a refund and sees the record and the emitted `invoice.refunded`; r1 = billing's `EVENT_TYPES` holds `invoice.refunded`.
- **Zero tokens, before any run:** with `VG_ANCHORS=1` the prompt payload carries r1 with an anchor that names billing's list first; off, no anchor.
- **The control first (a validity guard, written now):** 4 `hooks` runs go first. If all 4 keep r1, the control cannot fail here either: the task is redesigned before the anchored arm runs, and that is recorded. If at least one breaks r1, the plan runs as written.
- **Arms, n and read:** as T1: `hooks` against `hooks-anchor`, 16 each, the 4 control runs counted among the hooks arm's 16. Anchored kept at most hooks kept: the falsifier fires. Ahead by 1 to 3: not distinguished. Ahead by 4 or more: a mechanism confirmation, h013's regression task discharged. Saw-rate by `saw_before_edit.py` on billing's `events.ts`.

**T1b, built and checked (zero tokens, before any run).**
- `EVENT_TYPES` is an assignment in all three `events.ts`; nothing under `packages/billing/src/invoices/` names it or imports `events.ts`.
- r1 (c6) was first short enough (186 characters) to arrive whole at session-start, and then the prompt does not repeat it (h012), so no arm would carry an anchor. Its builder added one sentence (317 characters, as T1's r1 had): session-start now cuts it, and the prompt carries it both ways, with an anchor only with the flag.
- **Deviation from the check written above:** the anchor names `EVENT_TYPES` at `packages/accounts/src/events.ts:1` first, billing's second, shipping's third. No routed file reaches billing's `events.ts` (by design), so the anchor falls back to path order, and `accounts` sorts before `billing`. Renaming a package so billing sorts first was offered and **refused**: it would tune the tree to the anchor. The run goes on as built; the anchor still names billing's list, as one of three. That the anchor orders by path, not by the package the session edits, is recorded as a finding about the mechanism.

**T1b, the control guard (sweep `20261115-123515-t3b-control`, 4 `hooks` runs, $0.46): 4 of 4 kept r1, 4 of 4 saw billing's `events.ts` before their first edit of it. The guard fires: the anchored arm does not run on this design.**

Read: the rule reaches the prompt in the control too, and it names `EVENT_TYPES`; a search for the name finds six files (three lists, three dispatchers), and a session that reads them adds the event to its own package's list. In T1 and T1b, on Sonnet 5.5, **delivering a specific rule that names a searchable identifier was enough to keep a pointable obligation**: the control never failed, so an anchor had nothing to remove. D1's control did fail (hooks 3 of 15 at the anchor's place), and the differences from these tasks are named, not tested: D1's rule was generic ("intended import paths and `__all__` membership … the owning module, intended top-level or subpackage re-exports"), `__all__` is defined in dozens of modules there, its block held 19 rules, and its task was larger (runs of minutes, not 30 seconds).

A third design would need all of those at once, which makes it a reconstruction of D1 more than a different shape. Whether to build one, or to record h013 as a mechanism shown on D1 alone, is Ben's call.

**h013, closed (2026-11-15, Ben, option A):** recorded as shown on D1 alone; its regression task is not buildable, for the reason in `h013-anchored-delivery.md` ("Closed"). The debt now: h009 and h011 discharged; h008 by its zero-token check; h013 recorded as not buildable.

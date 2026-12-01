# h016-structural-rules

- **Status**: proposed (pre-registered 2026-11-18, before any measurement)
- **Runs that showed it**: none yet. Follows h014 (falsified 2026-11-15).
- **Category**: not a failure category. A product question: can rules derived from the code's structure earn a skill?
- **Layer**: Derived facts (the census and the crucial points it reads), with the skill as the delivery of what they find.

## Why, after h014

h014 asked whether Claude, with no person, finds the rules people **wrote down**. It does not: a median of 1 of 37. It is precise when it looks (11 stated of 18 places opened) and it looks at very little (0 to 6 of 20).

This hypothesis asks a different question: whether rules VibeGraph **derives from the code's structure** (a funnel, a guard before an effect, a payload shape, a single writer of a data zone, a layer) are worth proposing. The product claim, decided by Ben on 2026-11-18: **Claude proposes, a person ratifies.** The autonomous claim is closed. So the bar is precision and reviewer effort, not recall alone.

One risk shapes both tests. A rule derived from the code passes on the day it is derived: it says what the code does, not what someone decided must hold. Its value shows only when a later change breaks it, and its cost is a false block on a correct change. So test 2 measures exactly that, on history.

## Mechanism

The census (`src/server/project_direction.ts` `census`, `src/server/census_more.ts`) reads the stack index, the architecture model and the files, and proposes rules with checks (`role-only`, `import-only`, `precedes`, `generated-by`, `layer`). The harvest's `anchorsIn` (`src/server/rule_harvest.ts`) ties a sentence to IR facts. If structure-derived rules are worth a skill, then (test 1) a real share of the rules people care about sit on a crucial point the IR holds, and (test 2) derived rules, replayed over a year of history, flag violations that a later commit removed more often than violations that stayed.

## Test 1: structural reach (zero tokens, except a small judged sample)

**Input.** The 262 human-sourced invariants of the four reference lists (`bench/outside/invariants/*.md`: openai-agents-python 81, pydantic-ai 63, fastmcp 81, hono 37), and each repository's calibration tree at its pinned commit (the trees h014 used). VibeGraph at `main` (the sha recorded with the result). The earlier figure of "119 rules" was wrong; it is 262.

**Per rule, three levels:**
- **A, anchored:** `anchorsIn(rule text, known facts)` returns at least one anchor. The rule text is the list's Rule column only. The same with the Governs column added is reported beside it, never as the result (that column is the list author's annotation, often a path).
- **B, at a crucial point:** one of its anchors is one of:
  - a **funnel**: a file anchor that is a funnel's home, or a tool anchor a funnel wraps;
  - a **boundary tool**: a tool anchor whose stack role derives an effect (`effectFromRole` not null);
  - a **route**: a route anchor;
  - an **entry**: a function anchor that is an entry point's function;
  - a **payload key**: a key anchor;
  - **configuration**: an env anchor;
  - a **data zone**: a file anchor that writes a file or SQL zone.
- **C, derived:** a census candidate at the same commit has a subject that meets one of the rule's anchors: its check's tool equals a tool anchor; its check's target or `before` names a function anchor; or its files, glob or evidence cover a file anchor.

**Matcher check.** A fresh judge reads 30 rules drawn at random from those at level B, with their anchors, and answers per rule: does the rule constrain the named code fact as a structural point (its callers, imports, payload, writes, configuration, placement)? Reported as the matcher's precision. h014 showed a place matcher can credit a neighbouring sentence.

**Prediction.** A: 50 to 70% of the 262. B: 15 to 30%. C: under 5%. hono lowest at B: it is a library, and its map held only CI scripts.

**What it decides.**
- B under 15%: a structure-first skill cannot recover most of what people write down; its case rests on test 2 alone.
- B at 30% or more: a recall arm is worth a later run.
- C tells how much of that the census already proposes today.

**Deviation, recorded 2026-11-19, after the other three repositories' headline counts had been seen (the decision to drop it rests on the crash, not on those counts):** pydantic-ai is not measured. Its first run threw EISDIR in the envelope cache (a folder inside `.github/workflows`; a product defect, fixed on branch `h016-structural` with a test, `c257d6b4`). Its second run ran out of memory and took WSL down with it. Test 1 reports the other three repositories: 199 of the 262 rules. Test 2's runs are capped at 10 GB each in their own systemd scope.

### Test 1: result (2026-11-19, VibeGraph `2339a5df` on branch `h016-structural`, `bench/results/h016/test1.json`)

| repository | rules | A anchored | B crucial point | B kinds | C census | census candidates |
|---|---|---|---|---|---|---|
| openai-agents-python | 81 | 29 | 12 | entry 7, key 5 | 2 | 8 |
| fastmcp | 81 | 25 | 15 | entry 11, funnel 3, key 1 | 2 | 6 |
| hono | 37 | 8 | 3 | key 3 | 0 | 7 |
| **three repositories** | **199** | **62 (31%)** | **30 (15%)** | | **4 (2%)** | 21 |

With the Governs column added: A 172, B 78 (reported beside, never as the result).

**The matcher check:** a fresh judge read all 30 B rules (the sample was the whole set). **7 of 30 are YES (23%)**: 4 import rules (fastmcp I32 `mcp_types` not `mcp.types`, I33 never legacy `httpx`; hono I03 adapters import `hono` by package name; openai-agents I22 examples import decorators from one module) and 3 key rules (fastmcp I50 `transport_options` forwarded; openai-agents I04 `extra_path_grants` only from trusted code, I41 `conversation_id` never with a client session). Every "entry" match but one was a coincidence: a class name equal to an entry point's name.

**Read, as fixed:** B counted 30 (15%); corrected by the judged precision, about **7 of 199 (3.5%)**. That is under the 15% line: **a structure-first skill cannot recover most of what people write down. Its case rests on test 2.** A missed its prediction (31% against 50 to 70%); C held (2%). hono was lowest, as predicted.

**What it adds:** the structural rules people write are import rules and key rules, the two shapes VibeGraph's verbs already state (`import-only`, `payload-keys`). The "entry" kind should not count as a crucial point. Not measured: rules with a structural shape whose subject the IR does not know by name (B counts only anchored rules).

## Test 2: history backtest (zero tokens)

**Repositories, chosen by a rule fixed now.** Two public applications, not libraries: one Python, one TypeScript; an HTTP API and a database; at least 300 first-parent commits on the default branch in the 12 months before the pin; under about 2,000 parsed source files. Named now, checked against the rule after cloning, before any census: **mealie-recipes/mealie** (Python, FastAPI and SQLAlchemy) and **documenso/documenso** (TypeScript, Next.js and Prisma). If one fails the rule, the next named stands in: **paperless-ngx/paperless-ngx** (Python), **outline/outline** (TypeScript). The pin is the default branch's head on the day of cloning, recorded.

**Repositories as checked (2026-11-18, before any census; a deviation, recorded):**
- **mealie** passes: branch `mealie-next`, head `4b44fc6d5640`, 1,721 first-parent commits in 12 months, 723 Python and 321 TypeScript files.
- **documenso fails** the size rule: 2,332 TypeScript files. Its stand-in **outline also fails** it: 2,404. The rule named no third TypeScript repository.
- **Deviation:** two more were named before either was checked, in this order: umami-software/umami, then lukevella/rallly. **umami fails** on commits: 44 first-parent commits on `master` in 12 months (it merges to `master` rarely). **rallly passes**: branch `main`, head `baff1f07fd17`, 1,794 first-parent commits, 1,242 TypeScript files, Prisma.
- So test 2 runs on **mealie** and **rallly**.

**Commits.** C0 is the first-parent commit at or before the pin minus 365 days. Samples: the first-parent commits from C0 to the pin, at most 120, evenly spaced, C0 and the pin included.

**Candidates.** Every census candidate at C0 that carries a check. Kept only if it reads **pass** at C0 (a rule derived from the code that its own code breaks is not a candidate). Each is evaluated at every sample by the same evaluator as `check`. Nothing of the repository's code is run: VibeGraph parses it.

**Each candidate's trajectory:**
- **held:** never violated;
- **caught:** violated at some sample, then pass at a later sample (a violation that a later commit removed);
- **drifted:** violated at some sample and still violated at the pin (the code moved on and the rule did not);
- **lost:** unverifiable from some sample to the pin (its subject is gone or unreadable).

**The bar for a kind.** Kinds are the census basis prefixes (`funnel`, `role`, `layer`, `precedes`, `generated-by`). A kind **earns a skill** when, across both repositories, it has **at least 2 caught** and **caught at least as many as drifted**.

**Each catch is listed** with its two commits for a hand read: a violation removed later may be work in progress, not a mistake. The reading is recorded beside the count and never changes it.

**Prediction.** Most candidates hold. `import-only` and `layer` drift more often than they catch: code grows new importers on purpose. At most one kind earns a skill.

### Test 2: result (2026-11-19, VibeGraph `2339a5df`, 120 samples per repository, `bench/results/h016/test2.json`)

| repository | C0 to pin | census candidates with a check | pass at C0 | held | caught | drifted | lost |
|---|---|---|---|---|---|---|---|
| mealie | 2025-11-17 to 2026-11-18 | 6, all `layer` | 1 | 0 | 0 | 1 | 0 |
| rallly | to 2026-11-18 | 7, all `layer` | 7 | 2 | 0 | 1 | 4 |
| **both** | | **13** | **8** | **2** | **0** | **2** | **4** |

**The falsifier fires: no kind earns a skill.** `layer`, the only kind the census proposed on either application, has 0 caught against 2 drifted. Structure-derived rules, as the census derives them today, are not worth a skill.

**What each trajectory was:**
- **Drifted, mealie:** "the Alembic migrations do not import one another" (with today's imports as the allowed list). A migration added in February 2026 imports live application code (`mealie.repos`, the seeders, the locale config): 3 offenders, 7 at the pin. Read by hand: likely a real smell (a migration that imports live code changes when the code does), which the project kept. Recorded beside the count; it stays drifted.
- **Drifted, rallly:** "`packages/ui/src` imports only the packages it uses today". The project moved its components from Radix to `@base-ui` from March 2026: 1 offender, 63 at the pin. Read by hand: a deliberate migration, a false alarm.
- **Lost, rallly (4):** both rules on `packages/emails/src/previews` and both on `apps/web/src/app/components` went unverifiable because the folders stopped existing ("no parsed file … NOT treated as satisfied").
- **Held, rallly (2):** the two rules on `packages/emails/src/templates`.
- **Not candidates, mealie (5):** the five frontend `layer` rules were unverifiable on the commit they were derived from (a dynamic `import()` of a computed path), so the census proposed rules its own check cannot verify that day.

**Against the prediction:** "most candidates hold" failed (2 of 8). "`layer` drifts more than it catches" held. "At most one kind earns a skill" held (none).

**What it says:**
- **A `layer` rule built from "the packages they use today" is a snapshot of today's dependencies.** It breaks on any new dependency, deliberate or not, and over a year it caught nothing.
- **The test exercised one kind only.** The census proposed no `funnel`, `role-only`, `precedes` or `generated-by` rules on either application, so those kinds are untested here, not falsified.
- **Taken with test 1:** the structural rules people do write are import rules and key rules about a named thing ("never import legacy `httpx`", "forward `transport_options`"). They are statements of intent about one tool or one key, which the census does not derive. Neither the census's snapshot rules nor a structure-first discovery skill finds them.

**Not changed after the runs:** the bar, the kinds, the samples.

## Falsifier

For the claim that structure-derived rules are worth a skill: **no kind earns one in test 2.** Test 1 alone cannot falsify it; it says whether such a skill could also recover what people write down.

## What follows from each result

- A kind earns a skill: build one small skill for that kind (a closed worklist, the code attached, a verdict on every item, a person ratifies), as its own hypothesis with its own bar.
- No kind earns one: the census stays as it is (advice a person agrees), and no discovery skill is built.

## Not in this test (future work, dated 2026-11-18, also in TODO.md)

- The payload-shape join: the shape of a payload fetched from an API, tied to the schema the data map already finds, delivered by the hooks to any session editing a consumer.
- Rules from the app's direction ("traffic must be fast: parallelise, add a proxy").
- Rewriting a hot path in C; Lean proofs of traffic or cache properties.

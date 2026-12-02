# h025-risky-places

- **Status**: **failed 2026-11-30** (0 of 3 targets contained within 30 items; 1 of 3 contained at all, in a list of 441). Move 4, run: Semgrep's community rules found every catch. Pre-registered 2026-11-30, before anything is listed. Decided by Ben the same day. Zero tokens. Runs on the private field project by its own session; counts only come back.
- **Origin**: four negative results on finding rules (h014, h016, h017, h024). The rules that did catch real mistakes in the field replay were three boundaries a person wrote. Ben's decision: no more rule-finding tests; Claude never proposes a rule itself.
- **Layer**: none changed. This reads what VibeGraph already derives.

## The question

Before the three rules existed, did VibeGraph's derived list of risky places already contain what each rule guards? If yes, the product step is an interview: VibeGraph lists the places, Claude asks the person who may touch each, the person answers. If no, that idea is dropped too.

## Timeliness, said before the run

All three rules were written after the mistakes they flag in the replay (recorded 2026-11-28: "the rules postdate every catch"). The session confirms the dates per rule. If that holds, **the catches show capability, not timeliness**: the check can see those mistakes; no rule was in place to stop one.

## Definitions, fixed before anything is listed

**The three rules**: the rules with a catch in the replay (3, 2 and 1 commits in set T).

**A rule's target**: the name its check guards. For `callers-only`, `calls-through` and `guards` it is the target function. For `import-only` it is the module or package.

**The tree**: per rule, the parent of the first commit that rule flagged in the replay. One tree a rule. If the target does not exist in that tree, the result for that rule is "target not yet in the tree", which is a miss: an interview at that time could not have asked about it.

**The list of risky places**, from VibeGraph 0.58.4 on that tree, derived layer only (no rule store, no ratified groups, no agreed registry). An item is one of:

1. a funnel: a project module the stack index says wraps a tool;
2. a boundary tool: a third-party package whose role is `model-api`, `platform`, `db`, `queue`, `remote`, `cloud` or `agent-protocol`;
3. a broker box, and each command it carries;
4. a file placed server-only by a marker or a convention (a seed, not a file reached by the import walk);
5. a data zone with exactly one writer, and that writer;
6. a route or tool the exposure reading shows with no identity check.

Each item has one **subject**: a function, a file or a package.

**Contains the target**: one item's subject is the target function, the file that defines it, or the target package. Identity is by path or package name, exact. It does **not** count when the target's file appears only as evidence of another item, when only its folder or process box is listed, or when the match is by a shared word.

**Size**: the number of items in the list, and its share of the project's parsed files, are reported with every result. A list that names most of the project contains everything and tells a person nothing.

## Pass, fail

- **Pass**: at least 2 of 3 targets contained, each in a list of at most 30 items.
- **Fail**: fewer than 2 contained, or contained only in a list over 30 items.
- With 3 rules on one project, a pass says only "look further". It does not show an interview helps.

## Prediction

1 of 3 contained within 30 items. The targets I expect are call-level names inside application code, and items 1 to 6 are mostly modules and packages. I expect the list to run over 30.

## Move 4: the same three rules in other tools. Zero tokens.

For each of the three rules, try to state it in import-linter, dependency-cruiser and Semgrep (community rules, no cross-file engine), from each tool's documentation. Report a 3 by 3 table, each cell one of:

- **yes**: the tool states the same rule and would flag the same offenders the replay named;
- **partly**: it states a nearby rule, with what it misses (for example by name only, with no resolution through a re-export, or module-level where the rule is call-level);
- **no**, with the reason (wrong language, no such concept).

Where a cell is yes or partly and the tool is already installable with no change to the project, run it on the same catch commits in a throwaway worktree and count offenders found against the replay. If all three rules read yes in one tool, **say so plainly**: on these rules VibeGraph's check adds nothing that tool lacks.

Prediction for move 4, written before the session reports the rules' shapes: Semgrep reads partly or yes on all three (a call or an import by its written name, with paths left out; it misses a name reached through a re-export or an alias). dependency-cruiser reads yes on an import rule and no on a call rule (it works on modules). import-linter reads no where the guarded code is not Python. So I expect no cell where VibeGraph alone can state the rule, and the difference, if any, to be resolution: whose call it really is.

## Clarification and first facts, 2026-11-30, before any list exists

The session read the rule store and the tools' documentation only. No list has been generated and no tool has been run.

**"The first commit that rule flagged" was ambiguous.** It reads as every flagged commit (then two of the three rules land on one tree, the parent of the bulk import that set T leaves out) or as the first commit in set T. **Fixed: the first commit in set T.** The three rules are defined by set T, and set T leaves the bulk import out. This gives three distinct trees. The choice is made with no list seen.

**Correction (2026-12-02):** this file and the summaries built on it said "10 catches". The replay's count is 8 judged catches, 2 false blocks and, on 0.58.3, 2 unsure (`FINDINGS.md`, `LOG.md`, 2026-11-28 and 11-29).

**Timeliness, measured.** No rule predates any commit it flagged. One call rule (`callers-only`) was written 2 to 12 months after its four flagged commits; the two import rules (`import-only`) 5 to 12 months after theirs. **The 10 catches show capability, not timeliness.**

**Move 4 from documentation** (running the tools is still to come):

| Rule | import-linter | dependency-cruiser | Semgrep, community |
|---|---|---|---|
| call rule (`callers-only`) | no | no | partly |
| import rule, a package | no | yes | partly |
| import rule, a package, tests exempt | no | yes | partly |

- import-linter: Python only; the three rules guard TypeScript.
- dependency-cruiser: states "only these paths may depend on this package" exactly, with a test exemption, and resolves re-exports. It has no call-level condition, so it cannot state the call rule.
- Semgrep, community: states all three by written name with paths left out. It misses the receiver's identity on the call rule (any method of that name matches), and a load built through a require function under another name or a computed import.

No tool states all three. **Two of the three rules, and 3 of the 6 catches in set T, are stated in full by dependency-cruiser.** What is left to VibeGraph on this evidence is the call rule (3 catches), where the only other candidate matches by name. My prediction above held on every cell.

## Result, 2026-11-30. h025 fails.

Run by the field project's own session on VibeGraph 0.58.4, derived layer only, one throwaway worktree per tree, all removed after. Counts and kinds only.

| Rule | Parsed files | Items in list | Kinds 1 to 6 | Contained | By kind |
|---|---|---|---|---|---|
| call rule | 991 | **567** | 13 / 16 / 1 / 482 / 23 / 32 | no | |
| import rule, tests exempt | 668 | **441** | 16 / 13 / 1 / 378 / 16 / 17 | **yes** | 2 |
| import rule | 371 | **265** | 16 / 12 / 1 / 225 / 7 / 4 | no | |

- **Against the bar: 0 of 3 contained within 30 items. 1 of 3 contained at all.** The bar was 2 of 3 within 30. The prediction (1 contained, list over 30) held.
- No target was missing from its tree. All three existed and could have been asked about.
- **The hit**: a database client package, named as a boundary tool with role `db`.
- **The first miss**: a browser storage package. It is not a boundary the project leaves through, so none of the seven roles applies and it is not in the tool list. No other kind takes a package as its subject.
- **The second miss, close twice**: kind 2 names the package that provides the guarded function, not the function. Kind 3's broker box is the right box and placed 30 of 40 call sites, but carried 0 named commands, so its only subject was the vendor prefix.
- **Size**: the lists are 265 to 567 items, 57% to 71% of the parsed files. Kind 4 (files placed server-only by a marker) is 225 to 482 of each. The other five kinds together are 40 to 85, still over 30.

Seen after the run, changing no bar: without kind 4 the hit sits in a list of 63, and the result is the same.

### Move 4, run

Semgrep (community) and dependency-cruiser, run on the six catch commits of set T in throwaway worktrees. The replay counts offenders new against the parent; the tools report the whole tree.

| Rule | Catch commits | Replay, new | Semgrep, community | dependency-cruiser |
|---|---|---|---|---|
| call rule | 3 | 1, 1, 1 | 1, 1, 2 | cannot state it |
| import rule, tests exempt | 2 | 1, 1 | 1, 2 | 1, 2 |
| import rule | 1 | 1 | 1 | 1 |

- **Semgrep's community rules found all 6 catches, with 0 of 8 matches false.** The two cells reading 2 are a real offender an earlier commit added. The risk read from the documentation (any object with a method of that name) did not occur across 960 to 1,058 files a commit.
- dependency-cruiser found all 3 import catches. It sees two of the three load forms 0.58.2 missed and misses the inline require function, which 0.58.3 reads. Every tool, VibeGraph included, misses a require function under another name.
- **Said plainly: on these three rules and these six catches, a free tool finds everything VibeGraph's check found.** The documentation table read "partly" for Semgrep; the run reads "yes" on this evidence. What VibeGraph adds here is the delta against the parent (new, not the whole state) and, against dependency-cruiser only, one load form.
- **One difference the run showed, not counted as a result.** Both tools returned a clean zero when they had read nothing: dependency-cruiser skipped every TypeScript file three ways (support off, compiler looked for in the scanned folder, a compiler version in a gap of its accepted range), and Semgrep dropped a rule with a parse error and still exited 0. Four void runs before a right one. VibeGraph's verdict for "could not read" is `unverifiable`, never a pass. Whether that matters to a person is not measured here.

### What this means

- **No interview skill.** The derived list does not contain what a person chose to guard, and it is far too long to ask about.
- **The check is not the differentiator on this evidence.** `bench/DESIGN-check-as-report.md` named this case: "the check itself is the part in question, and the derived layer is what is left". Part 2's third log (does the map answer a question) is now the test that matters most.
- Three rules, one project. Semgrep's zero false matches is 8 matches; a common method name on another project could read differently.

## What follows

- h017 is withdrawn, except one line that stays a product behaviour: "state a boundary, report whether it is already broken and where".
- If this passes: an interview skill. VibeGraph lists the derived risky places, Claude asks who may touch each, the person answers, the answer becomes the rule. Not built before the result.
- If it fails: no interview skill. A person states boundaries unprompted, as the field project's person did.

## Limits

- Three rules, one project, one person's judgement of what mattered.
- The list's item kinds are chosen by someone who knows roughly what the rules guard. They are fixed here, before the list is made, and are not changed after.
- No project names, code or identifiers in this repository. Counts and kinds only.

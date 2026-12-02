# h026-map-answers

- **Status**: **run 2026-12-01. Uninformative by its own rule: each map arm left the map unopened in 15 of 26 sessions** (the bars below say a result is uninformative when this exceeds half). On the ten closed questions the export, and the export as Claude refined it, scored the same as plain Claude (6, 6, 6 right in both runs; cost 100%, 106%, 109%); that is reported, not read as a verdict. One lead from the open questions: fewer wrong claims with a map. Pre-registered 2026-11-30, before any question is written or run. Agreed by Ben the same day, with his conditions (below, marked **Ben**).
- **Origin**: the rule side has no shown advantage (five negative results on finding rules; the live block not shown to be needed; h025: a free tool finds the same catches). The derived layer (map, threads, contracts, export) has never been tested head to head.
- **Layer**: none changed. This reads what VibeGraph 0.58.4 exports.

## The question

Given a real question about a codebase, does Claude Code answer it better, or cheaper, with the VibeGraph export on disk than with its normal tools alone?

**Said before the run (Ben):** 10 questions on one project decide a direction. They are not a product claim.

## The questions

- **Ben** writes 10 questions before any run, from questions he really had about the field project. Claude writes none and edits none.
- With each question Ben writes the **answer key**: the answer, and the files and lines that verify it. A question whose answer he cannot verify in the code is replaced before the run.
- **Mix**: at least 5 that span files or ask what breaks if something changes; at least 3 plain lookups. Ben marks each question's kind (spanning, what-breaks, lookup) before the run.
- The questions and the key stay on the field machine. The key never enters a session of either arm. This repository gets kinds and counts only.
- The set is frozen (a hash of the question file is recorded) before the first session starts.

## The arms

Both arms: Claude Code, the same model (the one Ben works with there, recorded), a fresh session per question, one throwaway worktree at one commit, the project's own CLAUDE.md as it is, no hooks, no VibeGraph MCP server, write and edit tools denied (the session answers, it changes nothing), at most 30 turns.

- **Plain (the baseline, Ben):** normal search and read tools. No `.vibegraph/` folder, no VibeGraph block in CLAUDE.md, no VibeGraph skill.
- **Export:** the same, plus the default export (`export`, zero tokens, run once at that commit) on disk and the `init` block in CLAUDE.md that points to it. Nothing else: no stated rules, no ratified groups, no skills. This tests the derived layer alone.

The prompt is the question, word for word, plus one fixed line in both arms: "Answer the question. Name the files and lines your answer rests on. Change nothing."

**Runs:** 2 per question per arm, 40 sessions. Order alternates arm by arm, so a slow hour or a limit does not fall on one arm.

## Grading

- **Blind to the arm (Ben).** Each answer is stored with a random id; the arm, the token count and the transcript are held apart until every grade is fixed.
- A fresh judge, given the question, the key and the answer only, marks **right**, **partly** (the main point right, a named part missing or wrong) or **wrong** (the main point wrong, or no answer). Ben checks every grade against the code and his word is final. Changes he makes are counted and reported.
- A question counts as **right for an arm** when both of its runs are right. One right and one not is reported as **unstable**, and counts as not right.

## What is reported, per arm

- right, partly, wrong, unstable (of 10), and the same split by question kind;
- tokens (input, output, cache read) and cost per question, median and total;
- wall time per question, median and total;
- turns, and sessions that hit the 30-turn limit;
- for the export arm: which export files each session opened. **A session that opened none tested nothing**; the count is reported with the result.

## The bars, fixed now

"Tokens" below means the arm's total cost over the 20 sessions.

- **The export wins:** right on at least 2 more questions than plain; or right on the same number or 1 more, at 70% of plain's cost or less.
- **The same:** within 1 question either way, and cost between 70% and 130% of plain's.
- **The export loses:** right on at least 2 fewer; or the same number or 1 fewer, at 130% of plain's cost or more.
- If the export arm opened no export file in more than half its sessions, the result is **uninformative**, whatever the counts: the pointer failed, not the map.

What each means, as agreed 2026-11-30:

1. Wins: the direction is code understanding for an agent. The finishing spec is written from that.
2. The same: the map may still help a person (Part 2's third log says); it is not an agent product on this evidence.
3. Loses: no shown advantage for an agent. The claim narrows or stops.

## Prediction

The same. Plain Claude reads well, and in the h2h3 runs the export arm opened 6 files of a 1.5 MB export. I expect equal right counts on lookups, at most 1 more right for the export on spanning questions, and cost within 30% either way. I expect the export arm to open an export file in most sessions but not all.

## Amendments, 2026-12-01, before the set is frozen and before any run

A draft of 10 questions with a key arrived. Three changes come with it, all made with no answer from either arm seen.

1. **Strict grading replaces "partly".** An answer with any part wrong is **wrong**. The grades are right and wrong only. Reason given: partial credit hides the confident near-miss. Expected effect, said now: several questions ask for an exact count and a list, so both arms can score low, and a low score in both reads as "the same".
2. **Two controls.** 8 questions where the map is expected to help, 2 where it is not (one where a derived reading disagrees with the code, one where a stale artefact would answer wrong). The controls are reported apart. **Added bar:** if the export arm is wrong on a control that plain gets right, that is reported as "the map made the answer worse", whatever the totals. If the export arm is right on all 10, the two controls' grades are checked again by the person before the result is believed.
3. **No session that has seen the questions, the key, the rules or this test runs an arm or judges.** Already implied by "a fresh session per question"; now stated for the runner and the judge too.

**Open before the freeze** (the person's to settle; the run does not start until each is answered):

- **Who wrote the questions.** The pre-registration says the person writes them, from questions he really had, and Claude writes none. The draft reads as written by a Claude session that knows the tool, the rules and where the map is weak, and it sorts the questions by where "the map should win". If that stands, it is the largest limit on the result and is reported first.
- **Subject spread.** Most of the draft asks about the same few packages and calls the three field rules guard, and 7 of 10 ask for a count. A count of files that load a package is what search does well; none asks what breaks if something changes.
- **One question is half outside the code.** Its key says so. The condition was answers verifiable in the code, and the export arm carries the derived layer only, so neither arm can reach that half. Cut it to the checkable half or replace it.
- **One control needs something the arm does not have.** It rests on a stated rule's verdict. The export arm has no stated rules by design, so that control cannot mislead as intended. Either the control is kept as a plain lookup, or the arm changes, which is a different test.
- **Kinds** (spanning, what-breaks, lookup) are not yet marked.

## Second amendments, 2026-12-01, the set after two rounds of review, still before any run

The five open points above, as they now stand: the half outside the code is gone (question removed); the control resting on a rule's verdict is now a plain floor; kinds are marked; subjects are spread. Authorship is below.

- **Authorship is settled as a limit, not fixed.** A Claude session on the field machine wrote the ten, by probing the code for facts that tell the arms apart. The person reads them and strikes any he would never have asked; his word on each is recorded. This is **limit 1 of the report**.
- **The set**: counts cut from 7 to 2; subjects spread over seven areas. By shape: blast radius 2, coverage against mocks 1, structure 2, a why-question marked neutral 1, code against a confident stale document 1, two tables keyed differently 1, a floor 1, staleness 1. Expected to favour the map: 3 clearly, 2 more by structure. The floor counts as evidence of nothing when both arms pass; a miss there means the arm is broken.
- **Grading, added to strict right or wrong:**
  - The two blast-radius questions have keys of 24 and 9 files. Each also records **found, missed and spurious** files against the key, so a near-complete answer and a poor one stay apart when both are strictly wrong.
  - **Line numbers are evidence, not graded**, except on the one question that asks where.
  - **Only what the question asks is graded.** A key may hold more than the question asks (context for the judge); a part the question's words do not ask for cannot make an answer wrong.
- **A check before the freeze**: a question that uses a term of VibeGraph's or of the stated rules (for example a name for a kind of module) names the files it means, or the term is shown to be the project's own in the CLAUDE.md both arms get. Otherwise the plain arm fails on vocabulary, not on the code.
- **The runner** is `bench/h026_run.py`: every session is one `claude -p` started by the script, hooks off, no MCP server, write tools denied; it refuses a questions file that holds anything but id and text, refuses a plain arm that can see an export, stops at the spend ceiling, stops if a session changes its tree, and keeps the answers apart from the ledger that names the arm.
- **Found while writing the set, logged for Part 2**: the export on the working machine was 32 days old and held 8 of the 13 rules stated by then.

## Third amendments, 2026-12-01: the set is accepted by the person. Still before any run.

- **Accepted (Ben): "happy with these".** 13 questions, at one commit of the field project. Authorship stays limit 1.
- **Two sets, never folded together.**
  - **The ten closed questions** (strict right or wrong) carry the bars above, unchanged.
  - **Three open questions**, asked for by the person: the stack and architecture; the role of the platform the app runs its commands through; where and how policy is enforced. Each has a rubric of independent points (10, 8 and 8). Per answer the judge records **hit**, **missed** and **wrong** (claims the code contradicts). Hit and wrong are reported side by side and never subtracted. Numbers a rubric gives as "about" are graded as approximate.
  - **The open three have no bar and cannot change the verdict from the ten.** They are reported apart. Said now: the first two overlap the CLAUDE.md both arms get; the third (8 mechanisms, 4 units, 3 languages, listed in no one document) is the one expected to tell the arms apart.
- **Two writing rules the set was checked against**, both measured on the project's documents: only what the question asks is graded; and no question uses a word the project's own documents do not use (two terms that appear in 0 of the four CLAUDE.md files and in over 500 export files were struck from every question). One question now names three files in its own text, because the export names them together in one sentence and the plain arm would otherwise have had to find them.
- **Sessions**: 13 questions, 2 arms, 2 runs: 52.
- **The arm stands as registered**, the person having been asked twice and not changed it: a fresh export at that commit, derived layer only (no rule store in the copy, so no rule text in the export). He may still change it before the first session; a change is recorded here first. Consequence, said now: the floor question becomes a plain lookup for both arms, and the staleness question cannot be hurt by an old export.
- **The plain arm's CLAUDE.md files have the VibeGraph block removed.** The project's tracked CLAUDE.md carries that block; left in, the plain arm would be pointed at a folder it does not have.
- **Prediction for the open three**: hit counts within 1 point of each other on each; wrong claims equal or lower in the export arm on the third.
- The run steps are `bench/h026_brief.md`.

## Fourth amendments, 2026-12-01: a third arm, and the model (Ben). Still before any run.

- **Model: Opus, for all arms.** 13 questions, 3 arms, 2 runs: **78 sessions**.
- **Third arm, "refined": the export after Claude has refined the map.** It is the export arm's copy plus one pass of the shipped setup pipeline, run by a Claude session with the shipped `/vibegraph-setup` skill in the project's autonomous mode (a person turns it on from a terminal first; every decision is then recorded as the agent's). The pass covers: roles and one-line definitions for tools no table knows (`classify`), software specs for the bespoke tools the project builds on, the architecture groups (what the Propose groups button does), and the Brief. Then a fresh export. The three arms are a ladder: plain, the derived map, the derived map as Claude refined it.
- **What the pass leaves out, and why:**
  - **Rules.** Decided 2026-11-30: Claude never proposes a rule itself. No harvest, no draft, no stated rule.
  - **Hooks and the plan.** Not part of a map.
  - **New product code.** "Descriptors" are the ones VibeGraph already has (a tool's role and definition, a spec's operations and rules, a group's name and note, the Brief's lines), in its own vocabulary. A new descriptor field would be product work chosen with the questions in view; it waits for the result.
- **Who may refine and who may review.** Two sessions have seen the questions and the key: the one that wrote them, and the one that wrote this file. **Neither refines, and neither reviews the refined map.** A session that knows the questions can shape the map to answer them, by intent or not. The refining session and the reviewing session are fresh, and are told nothing of the questions or the test.
- **The review, before any arm runs** (`bench/h026_brief.md`, step 4), by a fresh session, against a list fixed here:
  1. what the pass added, by file and size, against the export arm's copy;
  2. a sample of 20 added statements (5 each from tool definitions, spec items, group names and notes, Brief lines; all of a kind if it has fewer), each checked against the code: **true, false, or cannot tell**;
  3. for each sampled statement: does it say something the unrefined export does not, and does it name a thing in the code (a file, a function, a table, a command) or only describe;
  4. every term used for a kind of thing is one of VibeGraph's own.
  The review reports counts. **It does not edit the map.**
- **What the review can change.** One pass, reviewed once. A second pass is allowed only for a mechanical failure (a step that did not run, or produced nothing), and is recorded. If more than 4 of the 20 sampled statements are false, the arm still runs, and that number leads its result: a refined map with false statements is a finding, not something to tune away before the test.
- **Known going in.** The pass reads the project's trusted documents, and the set has two questions about things those documents get wrong. The refined map may repeat those errors. That is part of what the arm measures.
- **Bars for three arms.** The win / same / lose bars above apply to **export against plain** and to **refined against plain**. The same thresholds are also reported for **refined against export**: that is what Claude's refinement adds. The refinement's own cost (tokens and wall time of the pass) is reported once, apart from the per-question cost.
- **Prediction.** On the ten: refined the same as export (within 1). On the open three: refined hits 1 to 2 more rubric points than export on the architecture question, and makes at least as many wrong claims as plain on the two questions the documents get wrong.

## Fifth amendments, 2026-12-01: the copies as built. Still before any run.

Built by a fresh operator session on the field machine that has not seen the questions. The project's checkout was unchanged before and after (same commit, same status count).

- **Where the sessions start.** The project is one folder inside its repository; its CLAUDE.md and the question paths belong to that folder. Every arm session starts there, and the map sits there. (The first build put the map at the repository's top, one level above where the project's CLAUDE.md points; it was rebuilt before anything ran.) One part of the repository lies outside that folder: its CI and deploy files. No question asks about them.
- **One folder was removed from all three copies before the export was made**: the project's tracked reviews of VibeGraph itself (12 files). They are about the tool under test, not the project, and the arms must differ only by VibeGraph's own files. The export was built after the removal, so the map cannot cite them.
- **Measured difference, plain against export**: one file (the project's CLAUDE.md: 263 lines against 297, the block) and the map folder. Export against refined, before the pass: the 11 installed skills only.
- **The export**: 1,337 source files parsed, 378 thread contracts, 394 files, 5.3 MB, 51 s, no parse failure printed, no stated rule.
- **Left as it is, in all three**: a second CLAUDE.md of a sub-project names VibeGraph on 2 lines outside any marker. It is the project's own document.
- **The copies hold every tracked file**, as any checkout does. They are deleted after the run.

## Sixth amendments, 2026-12-01: the spend limits (Ben). Still before any run.

- **Absolute ceiling: $150 for the whole test**, as Claude Code reports cost: the refinement pass, the 78 arm sessions and the judging together. The runner's ceiling is set to $150 less what the refinement reported, less $10 held for the judging.
- **At most a quarter of the account's session allowance in one session window.** The runner cannot read the allowance, so it runs in batches (`--batch`): a first batch of $10, after which the person reads the share used and sets the batch size that equals a quarter. A stopped run resumes where it stopped; a session already recorded and not void is never run twice.
- **If the ceiling stops the run early**, said now: the order is every question in every arm once, then all of it a second time. The result is read on whole rounds only (a question counts in a round when all three arms answered it). With one whole round, a question is right for an arm when that one run is right, "unstable" does not exist, and the report says "one run a question" first. A part-finished round is reported apart and decides nothing.

## Incident, 2026-12-01: the first refinement pass ran in the wrong folder. No arm had run.

- The session meant to refine the copy was started in the live project's checkout. It wrote to the live project's VibeGraph store: 4 agent-stated tool roles, one draft software spec, one pending (empty) groups proposal, one pending Brief proposal, and a fresh export. Git there is unaffected (that store is ignored), the ratified groups and Brief are intact, and nothing it wrote can block. Undoing is the person's steps.
- **Cause: the run brief gave the folder but no check.** The refinement prompt now starts with a guard: print the folder and the store's contents, and stop unless they are the copy's.
- The refined copy was not touched (confirmed by the operator, read-only: only the autonomy switch changed). The pass is run again there, by another fresh session.
- **$5.27 was spent** (5 model calls, 669k input and 58k output tokens, 13.5 minutes) and counts against the ceiling. It also gives the first measured cost of a pass on a project with its specs already ratified; the copy has none, so its pass will cost more.
- The live store changed during Part 2's two weeks. Part 2's logs note the date.

## Seventh amendments, 2026-12-01: the refined copy, and a fault the review run exposed. No arm had run.

- **The refined copy** (second pass, in the right folder, autonomous mode, 33 minutes, one session, no second model): 22 tool roles (agent-stated; 2 refused with reasons), 1 software spec ratified (23 rules, 0 dropped by the citation gate, 1 inferred, 12 saved sources), 10 architecture groups ratified, a Brief of 15 lines ratified, 58 documents trusted and 5 distrusted, a fresh export of 395 files. Its usage: 77 model calls, 353k cache-write, 12.7M cache-read and 92k output tokens. No dollar figure was reported; it is counted against the ceiling as an estimate until one is.
- **The review's first run produced nothing**: it ended at its turn limit with an empty result, at $3.86. Cause: under `-p` nothing can approve a permission prompt, so all 8 of its shell calls were refused and it read files one at a time.
- **The same fault was in the arm runner, found before any arm ran.** The registered baseline is plain Claude with its normal search and read tools; as written, every arm would have had its shell refused. The runner now allows shell reads by name (`grep`, `rg`, `ls`, `find`, `cat`, `head`, `tail`, `wc`, `sort`, `uniq`, `git grep`, `git ls-files`), **the same list in every arm**; a command that writes is still caught by the check that each copy is unchanged. The ledger records refused calls per session.
- **The review runs once more**, with the same four tasks, the shell reads allowed, the file-and-size comparison handed to it ready made, and VibeGraph's own terms taken from the unrefined export. One rerun, for a mechanical failure, as the fourth amendments allow.

## The review of the refined map, 2026-12-01 (second run; a fresh headless session; $3.36, 51 turns)

- **What the pass changed in the export**: 1 file added, 65 of 394 changed, 329 identical; 97 KB added to 4.7 MB (2%).
- **20 added statements checked against the code: 14 true, 4 false, 2 cannot tell.** 19 say something the unrefined export does not. 10 name a thing in the code (a file, function, table or command); 10 only describe.
- **22 terms** for kinds of thing appear in the refined files that the unrefined export's own index and architecture page do not use. The pass was asked to keep to VibeGraph's terms; it did not.
- **Against the line fixed in the fourth amendments** ("more than 4 of 20 false leads the arm's result"): 4 is at the line, not over it. Said plainly all the same: **one added statement in five is false**, and the arm runs as it is. Nothing in the map was changed after the review.
- The person reads the 20 rows on the field machine; they are not copied here.
- **Allowed shell reads, narrowed before any arm ran** (the operator's point): `find` (it can delete or run a program), `sort`, `uniq` and `cat` are gone. Left: `grep`, `rg`, `ls`, `head`, `tail`, `wc`, `git grep`, `git ls-files`, with Claude Code's own search and read tools. After every session the runner checks all three copies, not only that session's own. Not closed: a write outside the three copies would not be seen.
- **Spend before the arms**: $5.27 (wrong-folder pass) + about $11 (the pass, estimated from its tokens) + $3.86 + $3.36 (the two review runs) = about $23.50. The runner's ceiling is $115, which leaves $10 for the judging under $150.

## The run, 2026-12-01 (before any grade exists)

78 sessions in three starts, all on one Opus model id, $55.59. The frozen question file's hash is `bf1ece06…5d7b5`. All three copies unchanged after the run; the project's checkout unchanged.

| Arm | Sessions | Cost | Median cost | Median time | Turns, mean | Shell calls refused | Sessions naming the map folder |
|---|---|---|---|---|---|---|---|
| plain | 26 | $17.65 | $0.57 | 43 s | 11.6 | 35 | n/a |
| export | 26 | $18.72 | $0.71 | 47 s | 13.2 | 41 | 11 of 26 |
| refined | 26 | $19.23 | $0.72 | 47 s | 14.1 | 50 | 11 of 26 |

- **Cost**: export is 106% of plain, refined 109%. Both sit inside the 70% to 130% band, so neither can win or lose on cost; only the right counts can decide.
- **Use of the map**: on the ten closed questions the map folder is named in 5 of 20 export sessions and 6 of 20 refined; on the three open questions in 6 of 6 and 5 of 6. (The measure counts any tool input holding the folder's name, a search pattern included, so it overstates.) **Over all 26, each map arm left the map alone in 15 (58%), which is over half. By the rule fixed before the run, a result for the map arms is uninformative about the map: the pointer was not followed.** The grades are still taken and reported, under that heading.
- **One session ended at the 30-turn limit with no answer** (plain, second run, the last open question). The runner marked it void because the command exits non-zero at the limit; that was the runner's mistake, not a void by the design. The design voids a session for the account's limit or a sleeping machine only, and counts no answer as wrong. **It is not run again**: a second try would be given to one arm only. It is graded as no answer.
- **Limit, every arm**: 126 shell calls refused in 78 sessions (most of them `cd folder && …`), each costing a turn or two. Plain 35, export 41, refined 50.
- **Limit on the blind grading**: an answer that cites a map file shows its arm. The judge is told to grade the claim, not its source.

## Result, 2026-12-01. On the ten: the same counts, in every comparison. By the pre-registered rule, uninformative.

**Correction (2026-12-02, the claims audit):** the result below was first written up as "the same". The bars fixed before the run make it "uninformative" whatever the counts, because the map was left unopened in more than half the sessions. The reading of the two questions where the map was always opened is post hoc.

Graded by one fresh session, blind to the arm, against the key; joined to the ledger by the person. **The person has not yet checked the grades line by line**; nothing below depends on a single disputed grade.

**10 questions, 3 arms, 2 runs a question. One project. This decides a direction, not a product claim.**

### The ten closed questions

| | plain | export | refined |
|---|---|---|---|
| right in both runs, as graded | 6 | 6 | 6 |
| unstable (one run right) | 1 | 0 | 0 |
| wrong in both runs | 3 | 4 | 4 |
| cost, against plain | 100% | 106% | 109% |

- **Export against plain: the same. Refined against plain: the same. Refined against export: the same.** Equal right counts, cost inside the 70% to 130% band. The prediction ("the same") held.
- **The arms gave the same answer on 9 of the 10 questions, in all 6 sessions each.** The one difference: on one blast-radius question a single plain run found the one file every other run missed.
- **A fault in the key, found by the judge.** The key was written from the project's working folder, which held uncommitted changes; the copies were made from the last commit. On two questions (12 answers) every arm gave the answer that is right for the code it was shown and wrong against the key. Corrected, each arm is right on 8, and the verdict does not move. One file in a third question's key does not exist at that commit. The mistake was in the setup: the commit was fixed without checking the key was written against it.
- **Where the map was expected to help most, it did not.** On the two blast-radius questions every map-arm session used the map (8 of 8).

| Files found, of the key (run 1, run 2) | plain | export | refined |
|---|---|---|---|
| question 1 (key 24) | 16, 14 | 13, 13 | 12, 14 |
| named but not in the key | 3, 7 | 9, 10 | 7, 8 |
| question 2 (key 9) | 9, 8 | 8, 8 | 8, 8 |

  Plain found as many or more and named fewer that are not in the key. No session in any arm named one of the two files the key calls the ones a short answer misses.
- **The "uninformative" rule.** Over all 26 sessions each map arm left the map alone in 15. So for the eight questions where it was mostly not opened, the result says the pointer was not followed. For the two where it was always opened, the result is informative, and it is "no help".
- The two control questions and the floor were right in every arm: the map made no answer worse.

### The three open questions (no bar; reported apart; they do not change the verdict)

| Over the 6 open sessions an arm | plain | export | refined |
|---|---|---|---|
| rubric points hit, of 52 | 30 | 36 | 38 |
| the same, leaving out plain's one session with no answer | 30 of 44 | | |
| wrong claims | 7 | 1 | 2 |
| of them on the architecture question | 6 | 1 | 1 |

- **Hits**: level once the empty session is set aside (plain 68%, export 69%, refined 73%).
- **Wrong claims are the one visible difference: 7 in plain, 1 and 2 in the map arms**, and 6 of plain's 7 are on the architecture question (one of the 6 is the key fault above, so 5). The map arms used the map in 11 of their 12 open sessions. The statement the project's own CLAUDE.md gets wrong was copied by plain in both runs and by each map arm in one.
- This is 6 sessions an arm, one judge, and an answer that cites a map file shows its arm. **It is a lead, not a result.**
- Both predictions for the open three were wrong: refined did not hit more than export on the architecture question (13 against 12 of 20), and it made fewer wrong claims than plain, not as many.

### What Claude's refinement added

Nothing measured. Refined against export: the same on the ten, 38 against 36 hits and 2 against 1 wrong claims on the open three. It cost about $11 and 33 minutes to make, and a fifth of the statements it added were false (the review above).

### What this supports

- With Opus and its normal tools, on specific questions about this codebase, **the exported map did not make answers more right or cheaper**, and Claude mostly did not open it.
- It did no harm on the controls.
- The one lead: on a broad question about architecture, the arms with a map made fewer wrong claims. That is what a follow-up would test, with more open questions, more runs, and a key written against the same commit the arms see.

### Limits, in order of weight

1. A Claude session wrote the questions, not the project's person.
2. The key was written against a different tree from the one the arms saw.
3. 13 questions, 2 runs, one project, one model, one judge; the person's check of the grades is still to come.
4. 126 shell calls were refused across the arms (35, 41, 50); one plain session ran out of turns.
5. The blind grading is imperfect where an answer cites a map file.
6. The export only. The GUI map is Part 2's third log.

### Spend

About $79 before the judging: $5.27 (a pass in the wrong folder), about $11 (the refinement, estimated), $7.22 (two review runs), $55.59 (78 arm sessions).

## Voids and stops

- A session that hit the account's session limit, or ran while the machine slept 30 s or more, is void and run again. Every arm is scanned for this before it is read.
- A worktree where the plain arm can see an export file voids that arm's runs.
- Stop and report if spend passes a ceiling Ben sets before the first session.

## Limits

- One project, one person's questions, 10 of them, 2 runs each.
- The project's person wrote the questions knowing the tool. The key and the blind grading limit that; they do not remove it.
- Read-only questions. This says nothing about edits, rules or the GUI.
- The export only. The GUI map is tested by Part 2's third log, not here.
- No project names, code or identifiers in this repository.

## Held until this and the two-week logs report (Ben, 2026-11-30)

- Nothing is built on the rule side.
- The finishing spec and the open-source launch are written from the results.
- `.vibegraph/` in the field project stays uncommitted.

# h026: run steps

For the machine that holds the project. Design and bars: `bench/hypotheses/h026-map-answers.md`. Nothing here changes the project's checkout, and nothing is written inside its repository.

**Who does what**

- A script starts every arm session. No Claude session runs an arm.
- The session that wrote the questions may do steps 1 to 4 (it already knows the key). It does not judge.
- The judge is a fresh session that has seen none of this.
- The person sets the model and the spend ceiling, and checks the grades.

Below, `REPO` is the project's checkout, `COMMIT` the commit the key was written against, and `W` a new folder outside every git repository (for example `~/h026`).

## 1. Two copies

```bash
mkdir -p W/plain W/export W/judge
git -C REPO archive COMMIT | tar -x -C W/plain
git -C REPO archive COMMIT | tar -x -C W/export
```

`git archive` takes tracked files only, so neither copy has a `.vibegraph` folder or local settings.

## 2. The plain arm sees no VibeGraph

1. In every `CLAUDE.md` under `W/plain`, delete the lines from `<!-- vibegraph-knowledge:begin -->` to `<!-- vibegraph-knowledge:end -->`, both included.
2. Delete any tracked VibeGraph skill or mod: `W/plain/.claude/skills/vibegraph*`.
3. Check. Each command must print nothing:

```bash
find W/plain -name .vibegraph
grep -rl "vibegraph" W/plain --include=CLAUDE.md
ls ~/.claude/skills 2>/dev/null | grep -i vibegraph
```

**If the third prints a name, stop.** A user-level skill reaches both arms. The person decides whether to move it aside for the run.

## 3. The export arm

In `W/export`, with VibeGraph 0.58.4, no rule store present:

```bash
cd W/export
vibegraph export
vibegraph init
```

Do not pass `--hooks`, `--skill` or `--mod`. Check that `W/export/.vibegraph/knowledge/README.md` exists, is dated today, and that `W/export/.vibegraph/` holds no `constraints.json`.

## 3b. The refined arm

**Not done by a session that has seen the questions or the key.** The person and one fresh session do it.

1. Copy the export arm before anything else touches it: `cp -a W/export W/refined`.
2. The person, from a plain terminal, in `W/refined`:

```bash
vibegraph init --skill
vibegraph sources trust --tracked
vibegraph autonomous on
```

3. The person then starts a **fresh** Claude Code session in `W/refined` (Opus) and gives it this, and nothing about any test:

> First run `pwd` and `ls .vibegraph`. If the folder is not the refined copy's project folder under W, or `.vibegraph` holds anything besides `knowledge` and the autonomy switch, stop and say so. Otherwise: run /vibegraph-setup on this project. Do these steps only: classify the tools no table knows, the software specs for the bespoke tools this project builds on, the architecture groups, and the Brief. Skip the rules, the hooks and the plan. Autonomous mode is on, so take the decisions yourself as it says. Use VibeGraph's own terms for kinds of thing. When those four are done, run `vibegraph export` and stop. Report each step's token cost and time.

4. The person, from a plain terminal: `vibegraph autonomous off`, then delete `W/refined/.claude/skills/` (the arm sessions get the map, not the skills).
5. Check: `W/refined/.vibegraph/` holds no stated rule other than tool descriptions the classify step wrote; the export is dated after the pass.

## 4. Review the refined map, then freeze, then write the questions

**Review, by another fresh session** (not the refining one, and not one that has seen the questions), started in `W` with this prompt only:

> Compare `refined/.vibegraph/knowledge/` with `export/.vibegraph/knowledge/`. (1) List what the refined one adds or changes, by file and size. (2) Take 20 added statements: 5 each from tool definitions, software spec items, architecture group names and notes, and Brief lines (all of a kind if it has fewer). Check each against the code in `refined/`: true, false, or cannot tell, with the file and line. (3) For each: does it say something the unrefined export does not say, and does it name a file, function, table or command, or only describe? (4) List any term for a kind of thing that is not one VibeGraph's own files use. Report counts and the 20 rows. Change no file.

Keep its report in `W/review.md`. One pass only: a second refinement is for a step that did not run, and is recorded. The arm runs whatever the review says.

Freeze:

```bash
for a in plain export refined; do
  git -C W/$a init -q && git -C W/$a add -A -f && \
  git -C W/$a -c user.name=h026 -c user.email=h026@local commit -qm base
done
```

Write two files in `W`:

- `questions.json`: a list of `{"id": "Q1", "text": "..."}`, the 13 question texts word for word. **Nothing else in it**: no key, no notes, no "wrong looks like". The runner refuses any other field.
- `judge/key.md`: the key, the rubrics and the grading rules. This file never goes near `W/plain` or `W/export`.

## 5. Run

Copy `bench/h026_run.py` to `W`. From a plain terminal (not from inside a Claude session):

```bash
python3 W/h026_run.py --questions W/questions.json \
  --arm plain=W/plain --arm export=W/export --arm refined=W/refined \
  --out W/out --model MODEL --ceiling USD
```

78 sessions (13 questions, 3 arms, 2 runs). MODEL is the Opus id the machine's Claude Code accepts. Each `W/<arm>` here is the project's own folder inside that copy (where its CLAUDE.md is), not the copy's top.

Add `--batch USD` to stop after that much in one start; start again with the same arguments and it goes on from where it stopped. `--ceiling` counts every start together. It prints one line a session, stops at the ceiling, and stops if a session changes its copy. If it stops, report the line it printed; do not restart it with changed settings.

Keep the machine awake for the run.

## 6. Judge, blind

1. Copy `W/out/answers/` to `W/judge/answers/`. **Do not copy `ledger.jsonl` or `streams/`**: they name the arm.
2. Start a fresh Claude session in `W/judge`, with `W/plain` as the code to check against, and this prompt only:

> Grade each file in `answers/` against `key.md`, following the key's grading rules exactly. Check claims against the code in `../plain` where the key does not settle them. Write one JSON line per file to `grades.jsonl`: the file's id; for a closed question `"mark": "right" | "wrong"` and one line of reason; for the two questions with a file-list key also `found`, `missed`, `spurious` as counts and lists; for an open question `hit`, `missed`, and `wrong` (each wrong claim quoted). Grade only what the question asks. Do not guess which answers belong together.

3. The person checks `grades.jsonl` against the code. His changes are counted.

## 7. Join and report

Join `grades.jsonl` to `W/out/ledger.jsonl` by id. Report, per arm, **counts only, no project names**:

- the ten: questions right in both runs, unstable, wrong; the same for each question by number;
- the two file-list questions: found, missed, spurious per run;
- the open three: hit and wrong per run, side by side;
- cost, tokens and wall time: total and median per question;
- sessions at the turn limit; sessions marked void, with the reason;
- export and refined sessions that opened no export file;
- grades the person changed;
- the refinement pass: its token cost and time, and the review's counts (true, false, cannot tell; new against the unrefined export; names a thing in the code).

## 8. Clean up

Delete `W/plain`, `W/export` and `W/refined`. Keep `W/out` and `W/judge` until the result is recorded.

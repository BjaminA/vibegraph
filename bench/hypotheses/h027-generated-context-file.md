# h027-generated-context-file

- **Status**: recorded 2026-12-02, **not run**. Written for the paper's future work. Nothing is built for it. **Superseded 2026-12-06 by h030** (`h030-generated-context-file.md`), which keeps the question and replaces the design: G is written by `readme sync` from the stated rules plus the code, not by `export` plus an unreviewed harvest, and a code-only arm is added. This file is kept as it was; it will not be run.
- **Origin**: the claims audit (`paper/claims-audit.md`). Every context-file arm in the bench used rules written by people: the repository's maintainers on D1, the bench's author on D2 and D3, this project on the head-to-head example. No arm compared a context file VibeGraph produced with one a person wrote.

## Related work found after this was recorded (2026-12-02)

[Gloaguen 2026] (arXiv:2602.11988) compared LLM-generated context files with developer-written ones on task success (SWE-bench Lite and CTXbench). Developer-written files beat LLM-generated ones (p = 0.038), and neither reliably beat no file.

What stays open here, and why this test is still worth running:
- G is derived from a structural analysis of the code, not generic generation.
- The outcome is whether stated rules are kept, judged by an independent oracle, not task success.

## The question

On the same tasks and arms, does a context file VibeGraph produces from the code keep the rules as often as a context file a maintainer wrote?

## Arms (each a `CLAUDE.md` at the tree's root, nothing else)

- **M**: the maintainer-written file. On D1 this is the repository's own `AGENTS.md` at the parent commit, as the bench's existing `claudemd` arm uses it.
- **G**: the file VibeGraph produces with no person's input: `vibegraph init` and `vibegraph export` on the stripped tree, with no rule stated by a person.
  - The rule-harvest command (`constraints harvest`) may add candidates. It runs with its output accepted as is, since no person reviews it in this arm.
  - The exact command list is fixed in the plan file before any run.
- **P**: plain, no context file.

## Tasks and runs

- D1 (openai-agents-python, three of the 128 maintainer rules).
- D3 (click, three of fifteen rules constructed for the bench).
- Sonnet 5.5, the bench image of the day, 16 runs per arm per task.
- Scored by the existing oracles, which share no code with VibeGraph.

## Prediction

G keeps the rules about as often as P, and less often than M.

The rules are not derivable from the code: h014, h016, h017, h024 and h025 all failed to recover rules like them. Whatever G adds is the map, which h026 did not show to change answers.

## Falsifier

"A generated context file can stand in for a maintainer's" is falsified if G's clean runs are at least 4 below M's on either task.

The prediction above is falsified if G's clean runs are at least 4 above P's on both tasks.

## Limits, fixed now

- Two tasks, one model.
- D3's rules were written for the bench, so on D3 "M" is a bench author's file, not a maintainer's.
- G's contents depend on the VibeGraph version; the version is recorded with the run.

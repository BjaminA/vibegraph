# VibeGraph: what it set out to do, and what the bench found

## The bet

AI coding tools all run on the same frontier models. What a model cannot get by
reading your code is the incident that made a rule necessary, how the in-house
platform you build on behaves, and what you are building towards. That
knowledge sits in people's heads, a wiki, or a file the model may not open.

The bet was that an agent needs two things it does not have: a structural map
of the codebase, and rules that are checked on every edit. VibeGraph was built
to supply both.

## What it is

Three layers that never blur:

- **Derived**: what the code is. Threads, architecture, data flow, reachability.
  Built by deterministic scripts, for no tokens.
- **Stated**: what the code must do. Rules with checks, software specs,
  architecture groups. Written by people, or by a model and labelled as a
  proposal until a person agrees.
- **Planned**: what the code will become.

Four Claude Code hooks, installed on request, connect them to a session. Two
deliver context; two check each edit.

Every verdict is one of three: pass, violated, unverifiable. Unverifiable is
never counted as a pass.

## What the bench found

The bet was tested, with a falsifier written before each run. Most of it did
not hold. The README's "What was measured" table has the numbers and their
sample sizes; `bench/` has every experiment.

- **Giving an agent the rules matters.** A session that cannot see them breaks
  them.
- **How they are given does not.** The hooks tied with a `CLAUDE.md` that states
  the rules.
- **A block on the edit has not been shown to change an outcome.** Where it
  could be switched off by itself, the result was the same with and without it.
- **The check works as a detector, and is not unique.** It saw 8 real mistakes
  in one project's history (2 false blocks, 2 unsure). A free tool found the 6 it
  was compared on. The rules had been
  written after those mistakes.
- **Rules cannot be found automatically.** Five approaches, five negative
  results. A person has to say what must hold.
- **Structural rules reach few real mistakes.** 1 of 120 fix commits.
- **The map was not shown to make a frontier model's answers better.** The model mostly
  did not open it.

One lead is left: on broad questions about architecture, sessions with the map
made fewer claims the code contradicts. It rests on 6 sessions an arm.

## What that means

The models improved faster than the bet assumed. A frontier model reads code
well enough not to need the map, and follows a stated rule well enough not to
need the fence. That is a finding about where agents are, and it is the main
thing this project has to offer: a measured answer, negatives included, to a
question several tools assume the answer to.

## What is not known

- **Whether the map helps a person.** Every experiment asked whether it helps
  an agent. The viewer, the threads and the architecture view have not been
  tested with people.
- **Anything beyond the samples.** One private project, six public
  repositories, mostly one model. A weaker model or a much larger codebase
  may read differently, and VibeGraph itself has scaling limits there.
- **The lead above.**

## Earlier directions

Earlier versions of this document proposed regulated-software traceability,
scientific-pipeline rulesets, formal semantics for the check kinds, and long
agent loops. None was tested. The bench's results on what rules can express
(about 1% of the rules people write, faithfully) count against the first two
as they were described. They are recorded here so nobody takes their absence
for a result.

## Limits that stay true

- A green check proves self-consistency, not correctness.
- Static tracing marks the gaps it knows of (`dynamic`, `unresolved`).
  Measurement has also found gaps it did not mark; each was fixed when found,
  and the next one is not known.
- On outside codebases, first runs have missed or misread large parts of a
  system. A new codebase should be expected to need a review.
- It does not scale freely with file count.
- A block can be wrong: 2 of 12 in the one history it was replayed over, and 2 more unsure.

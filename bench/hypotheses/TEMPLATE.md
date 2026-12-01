# h000-short-name

- **Status**: proposed | measuring | accepted | reverted
- **Runs that showed it**: sweep id and run ids (dev or false-positive set only, never holdout)
- **Category** (`bench/taxonomy.md`):
- **Layer** (the skill's table), and why this layer and not the one below it:

## Mechanism

One sentence naming the code path. If it cannot be written, the diagnosis is
not finished.

## Adjacency

What sits next to the change and what happens to each (the skill's list for
this layer). Anything not ruled out gets a measurement:

- 

## Prediction

- Target category:
- Every other category:
- False-positive rate:

## Falsifier

The result that would mean the mechanism is wrong:

## Change

Commit, module, and the flag that turns it on and off (or the two image
commits, for the parser):

## Result

Paired dev and false-positive sweeps against baseline (sweep ids), the three
acceptance conditions each with its number, and the decision. If reverted: what
the result implies about the mechanism.

## Regression task

The corpus task that exercises the same mechanism in a different shape, or why
none could be built (then escalate).

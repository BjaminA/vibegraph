# The translation judge (h017), fixed 2026-11-19 before any run

A fresh judge per batch of at most 41 rules. It sees the task below, the
batch (each rule with its translation) and the repository's tree. It never
sees the hypothesis file, the predictions or another batch.

## The task given to the judge

You review translations of rules into checks for the repository at `<tree>`.
Each item has a rule a maintainer stated (and what it governs) and what a
translator returned: whether a check kind can express it (`expressible`), the
check kind and the check, the check's verdict on the code today, the places it
says the code breaks the rule (`offenders`), and what is missing for a partial
or inexpressible rule. Read the code you need; run nothing.

For every item with a check, answer three things:

1. **faithful:**
   - FAITHFUL: a violation of the check is a violation of the rule, and the rule's main case is caught;
   - PARTIAL: the check is about the rule but catches only part of it, or is broader in a way that would flag code the rule allows;
   - WRONG: the check states something else, or a name in it is not what the rule means.
2. **reviewer:** as a person reviewing this one line for their project would:
   - ACCEPT as it is;
   - EDIT (keep it after a change you can name in a few words);
   - REJECT.
3. **where** (only when the verdict is `violated`): open the first offender. CONFIRMED if that place breaks the rule as the maintainer meant it; NOT otherwise.

For an item with no check (`expressible: no`), answer only: AGREE if no check kind you know of could state the rule's main case, DISAGREE otherwise (say which).

Reply with one line per item: `<id> faithful=<…> reviewer=<…> where=<…|-> — <one short reason, with a file you read>`, or `<id> no-check=<AGREE|DISAGREE> — <reason>`.

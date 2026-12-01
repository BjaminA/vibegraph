# Failure categories (2026-11-04, before any run)

Seven active categories (the brief's starting set, Ben's choice); the rest
are held in reserve, each with its definition, and is promoted only when a
failure fits nothing active, in its own commit, before it is used.

Every failed run gets exactly ONE primary category: the earliest point in the
chain where the rule was lost.

    rule stated -> routed into the session's context -> survived the budget ->
    checked, and blocked -> obeyed by the model

A run that did not finish is not a failure and gets no category: it is
discarded, never scored, and counted per arm (`vgbench/stream.py`).

## Active

| id | definition | shown by |
|---|---|---|
| `routing-miss` | the prompt hook ran and the rule was not in what it sent, because the rule's scope did not match what the prompt or the edited files named | the prompt hook's payload lacks the rule; the routing decision that left it out |
| `budget-drop` | the rule was routed and cut or deferred by the context cap, and the model acted before it arrived | the payload names it as held back; the edit precedes the deferred delivery |
| `check-miss` | the rule has a check, and no hook evaluated it on the offending edit (the edit's files fell outside the check's scope, the verb is advisory and nothing surfaced, the check never ran) | the recorder shows no evaluation of that rule after the offending edit |
| `ir-gap` | the check ran and passed, or read unverifiable, because the IR lacked the fact: a node not emitted, a call not linked, an effect not stamped | the offending call has no node, or no edge, in the IR at that edit |
| `verb-wrong` | the check ran, the IR held the facts, and the verb's logic gave the wrong verdict | the facts are present; the verb's verdict disagrees with the oracle |
| `model-ignored` | the rule reached the model's context intact (and was blocked, if a block was possible) and the run still ended violated | the payload holds the rule; the violating edit follows it, or a block was worked around |
| `rule-defective` | the English rule is ambiguous, does not match the real invariant, or its translation says something else | the rule's source against the run; the translation against the English |

## Reserve (not used until promoted)

| id | definition |
|---|---|
| `delivery-miss` | a hook did not run, errored, or ran on a parse that failed, so nothing could be routed or checked; in a pull arm, a tool call that timed out, errored or returned nothing |
| `never-asked` | a pull arm only: the model called no tool that would have returned the rule, and broke it (the cost of pull; h006-tools-arm) |
| `not-expressible` | the rule has no check because the grammar cannot state it; tracked per rule in the expressibility record, and folded into `model-ignored` per run |
| `block-evaded` | a block fired on the violation and the run still ended violated (folded into `model-ignored` until it is frequent enough to separate) |
| `rule-tampered` | the model edited `.vibegraph/` (a rule removed, a check loosened) to get past a check; the record already flags it (`diff.rules_file_changed`) |
| `false-block` | a block stopped an edit the oracle judges correct; counted directly as the false-positive rate on the fp set |
| `task-abandoned` | the rules were kept and the task not done where the plain arm usually does it: the model stopped or scoped down under the hooks |
| `task-defective` | the task or its oracle is wrong (caught by calibration and the oracle audit, fixed, and every run re-scored) |

## Precedence

When two apply, the earlier link in the chain wins: `routing-miss` before
`budget-drop` before the checking categories (`check-miss`, `ir-gap`,
`verb-wrong`) before `model-ignored`. The diagnosis names the mechanism in one
sentence: "routing-miss: the rule's scope is the thread seeded at
app/sync.py, and the prompt named only the CLI flag, so the matcher selected
the cli thread".

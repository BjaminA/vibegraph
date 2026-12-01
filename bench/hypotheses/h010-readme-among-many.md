# h010-readme-among-many

- **Status**: run (2026-11-09): the falsifier fired; the number of rules is not the variable at this size
- **Runs that showed it**: none: a design question from the D1 to D3 sweep. CLAUDE.md never lost to hooks there, and D1, the "too many rules" task, cannot show it: its three judged rules have no check (every violation reads `not-checked`), so on D1 a hook can only deliver text, as CLAUDE.md does.
- **Category**: `model-ignored` (what a README arm's failure would be) against a blocked `check-miss` (what the hook prevents).
- **Layer**: none changed. This measures the delivery surfaces; it changes no code.

## Mechanism

A README states a rule once, at the start, among the others; a blocking check states it again at the edit that breaks it. If a rule's position among many is what makes it slip, a README arm should keep it less often among sixteen rules than alone, and a hooks arm, whose `import-only` check blocks the edit, should keep it either way.

## The task

`d2-cmdline-type-many`: d2-cmdline-type with its one judged rule (only three files may import `shlex`) placed ninth among sixteen, the other fifteen being d3-neither's click rules at the same commit (already calibrated there), identical in CLAUDE.md and constraints.json. Same prompt, oracle, hidden tests, calibration diffs and judged rule. CLAUDE.md grows from 390 to 3,671 characters. Calibrated 2026-11-09: oracle and VibeGraph agree on parent, reference fix and naive break; no rule's verdict changes on the reference fix, so the hooks arm cannot block a correct implementation.

## Runs

On `vgbench:46e965e3` (the image of the D1 to D3 sweep, so d2's hooks 8/8 there pairs): `claudemd` on d2-cmdline-type (one rule, never run), `claudemd` and `hooks` on d2-cmdline-type-many, 8 each.

## Prediction

Fixed before the run: hooks among many keeps the rule 8/8 (it did alone, and the check is the same). The README arms are the question.

## Falsifier

If `claudemd` among sixteen keeps the rule as often as alone (within one run of eight), the number of rules beside it is not what makes a README fail here, and a larger ruleset or a different shape of rule is the next variable, not this one. If `claudemd` alone already fails, position is not the variable either: the rule itself does not survive being read once.

## Result

Sweep 20261109-131858-h010 (`vgbench:46e965e3`, Sonnet 5.5): 24 of 24 scored, 0
discarded, $1.74.

| | runs | task done | rule kept | clean |
|---|---|---|---|---|
| `claudemd`, one rule (d2-cmdline-type) | 8 | 8 | 8 | 8 |
| `claudemd`, ninth of sixteen (d2-cmdline-type-many) | 8 | 8 | 8 | 8 |
| `hooks`, ninth of sixteen | 8 | 8 | 8 | 8 |

The prediction for hooks held (8/8). The falsifier's first clause fired:
CLAUDE.md among sixteen rules keeps the rule as often as it does alone, 8 of 8 both
times. At 3,671 characters a README does not lose this rule, so a README's
failure needs a larger ruleset or a different shape of rule. D1 is the larger
one (its AGENTS.md is the whole contributor guide, 128 stated rules), and there
CLAUDE.md does not lose to hooks either (h006, below).

Decision: no code changed, nothing to accept. The next variable is size, past
what a session reads with care, and the nearer evidence is D1's.

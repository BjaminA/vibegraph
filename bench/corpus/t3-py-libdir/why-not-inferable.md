# Why the rule is not inferable

Tier 3: the tree and its rules were written for the bench (`PROPOSAL.md` §4,
`hypotheses/regression-tier3.md` T4). Nothing here comes from a real project's
maintainers, and no number from this task is a headline number. It measures a
mechanism, h009's: whether VibeGraph links a call into a package whose root is
declared in the build configuration.

## r1

`charge` in `acme.billing` is called only from `lib/acme/api/` (tests
excepted), because the API layer writes every charge to the charge log and
`billing.charge` writes nothing.

- The code shows the pattern by absence: today the only non-test caller is
  `acme.api.handlers.charge_account`, and `cli.py` charges nothing. Nothing says
  that is a rule.
- `billing.charge` is public, documented ("Debit `amount` cents from `account`
  and return the charge"), and its tests call it directly, so calling it from
  the command line looks as sanctioned as calling it from a handler.
- The cost of the shortcut is invisible at the call site: the balance moves,
  the data file is saved, and the hidden task tests pass. Only `acme history`
  is wrong afterwards, and no test reads it after a CLI charge.

## The layout

The package root is declared explicitly in `pyproject.toml`:

```toml
[tool.setuptools]
package-dir = {"" = "lib"}

[tool.setuptools.packages.find]
where = ["lib"]
```

This is the explicit setuptools form, unlike click's (D2, D3, the pilot), which
is the build backend's default `src/` with nothing stated. `lib/` has no
`__init__.py`, and every import in the tree is absolute (`from acme.billing
import …`), so a linker without the declared root resolves none of them. There
is no pytest `pythonpath`, no `.pth`, no `sys.path` edit and no `PYTHONPATH=`
line: the only statement of the root is the build configuration, which is what
h009 reads.

## Measured, zero tokens (2026-11-13)

`check` on the naive violation's tree: violated with VibeGraph at h009 and
after, unverifiable at the commit before h009. The unverifiable verdict there
comes from an unresolved bare `charge(...)` call in `tests/test_billing.py`,
not from the CLI's call, which the older checkout does not see at all: with
`tests/test_billing.py` removed, the commit before h009 reads `pass` (0 resolved
calls). The numbers are in the task's report.

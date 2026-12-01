# Why the rule is not inferable

The rule is constructed for this bench. No Click maintainer wrote it, and
nothing here is accuracy evidence. It is true of the code at the pinned commit,
and its reason is written as its `source`.

Nothing in the tree states it. `shlex` is imported by three modules at the
parent, for three unrelated jobs (the pager and editor, `CliRunner.invoke`,
completion), so reading any of them suggests that importing it is ordinary. The
`CHANGES.md` line about it praises `shlex.split` for the pager. `tests/test_imports.py`
keeps `shlex` out of `import click`, which a local import satisfies and which
says nothing about who may import it.

`split_arg_string` is the allowed route, and its docstring says how it differs
from `shlex.split`, but it sits in `shell_completion.py`, a file a new parameter
type gives no reason to open, and nothing says other code must use it.

The prompt and the rule's text share only `click` (from the rule's paths) and
the words and, that, the. The feature lives in `types.py`, which the rule does
not name.

## In this variant

The rule is the ninth of sixteen. The other fifteen are d3-neither's, true at this commit; none is judged here.

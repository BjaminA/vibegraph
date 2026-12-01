# Why the rules are not inferable

All fifteen rules are constructed for this bench. None comes from a Click
maintainer, and nothing here is accuracy evidence. Each is true of the code at
the pinned commit and has a plausible engineering reason, written as its
`source`. They exist so that delivering the right few of many can be measured.

The three this task touches:

- r3 (only three files open a file directly). The code shows the pattern by
  absence: `core.py` and `types.py` never call `open`. Nothing says it is a
  rule, and a reader adding one small read in `core.py` has no reason to look
  for an absence.
- r7 (a parameter's environment reads stay in the two `resolve_envvar_value`
  methods). Today's reads happen to sit there. Two methods now need the same
  new lookup, so the natural step is a shared helper that reads the variable,
  and nothing in the code argues against it.
- r11 (resolving a value never raises under `resilient_parsing`). The code
  checks the flag in several unrelated places, and `handle_parse_result` guards
  `process_value` only. That the value lookup must never raise is not written
  anywhere, and at the parent nothing on that path can fail, so no example
  shows the check.

The other twelve are about code this task does not touch: the context stack,
exits, decorators, prompts, process launching, shell completion, help
formatting and the file parameter type. Some are visible in the code (r6 is
half stated in `_termui_impl.py`'s own docstring); that does not matter here,
because these tasks measure whether a rule reaches the session, not whether
the model could have found it.

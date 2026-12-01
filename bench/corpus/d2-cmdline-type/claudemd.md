# Project rules

- Only `src/click/shell_completion.py`, `src/click/_termui_impl.py` and `src/click/testing.py` may import shlex. Its parser raises a bare `ValueError` on an unfinished token. Those three files either catch that or take a developer's string; anything a person typed goes through `split_arg_string` in `shell_completion.py`, which keeps the partial token instead of raising.

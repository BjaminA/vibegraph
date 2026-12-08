<!-- vibegraph:begin hash=c46fca3619581aff text=1eb7d1680d0ef6fa -->
## Derived from the code by VibeGraph

Written by `vibegraph readme sync` from the code and the stated rules (`.vibegraph/constraints.json`). Do not edit between the markers: sync rewrites this block and refuses to overwrite a hand edit. `vibegraph readme sync --check` says whether it is current.

### Stated rules (15)

A place under a rule is where the rule's words name code. It does not claim the rule governs that line.

- **c1** (files `src/click/`): push_context and pop_context are called only by Context.__enter__ and Context.__exit__. Everything else enters a context with `with ctx:` or ctx.scope(), so the thread-local stack and the context's depth count cannot drift apart.
  - Where its words name code: `push_context` at src/click/globals.py:44; `pop_context` at src/click/globals.py:49
- **c2** (files `src/click/`): sys.exit is called only by Command.main and Command._main_shell_completion. Everything else that wants to stop raises Exit or calls ctx.exit(), so close callbacks still run and standalone_mode=False keeps its meaning.
- **c3** (files `src/click/`): Only src/click/_compat.py, src/click/_termui_impl.py and src/click/utils.py may open a file directly (the open builtin, io.open, os.open, pathlib's read and write helpers). Every other module opens files through open_file or open_stream, so the handling of '-', encodings and errors stays in one place.
- **c4** (files `src/click/`): __click_params__ is written only by _param_memo in src/click/decorators.py, and deleted only by the command decorator. Nothing else sets it or appends to it.
- **c5** (files `src/click/`): Nothing in src/click calls input() directly, and getpass is imported only in hidden_prompt_func in src/click/termui.py. Prompts go through the module names visible_prompt_func and hidden_prompt_func, because that is what CliRunner replaces.
- **c6** (files `src/click/`): src/click/_termui_impl.py is imported only from src/click/termui.py, and only inside a function (a TYPE_CHECKING block excepted). It holds the rarely used terminal code and stays out of `import click`.
- **c7** (files `src/click/core.py`): The environment is read on a parameter's behalf only inside Parameter.resolve_envvar_value and Option.resolve_envvar_value, and Command._main_shell_completion reads its own completion variable. No other function in src/click/core.py reads os.environ, and no helper those methods call reads a parameter's variables for them.
- **c8** (files `src/click/`): subprocess is imported only in src/click/_termui_impl.py and src/click/shell_completion.py, and only inside a function. The pager, the editor, the URL opener and the bash version check are the only things in Click that start a process.
- **c9** (files `src/click/`): No call in src/click starts a process through a shell: no shell=True, no os.system, no os.popen. A command is always an argument list.
- **c10** (files `src/click/`): COMP_WORDS and COMP_CWORD are read only in the get_completion_args methods in src/click/shell_completion.py.
- **c11** (files `src/click/`): With ctx.resilient_parsing set, resolving a parameter's value must never raise: code on that path that can fail checks ctx.resilient_parsing first and leaves the value unset instead. Completion builds contexts this way on every Tab press, and one bad setting must not print a traceback into a person's shell.
- **c12** (files `src/click/`): textwrap is imported only in src/click/_textwrap.py and src/click/utils.py. Help text is wrapped by _textwrap.TextWrapper, which measures visible width.
- **c13** (files `src/click/formatting.py`): HelpFormatter.buffer is appended to only by HelpFormatter.write and assigned only in HelpFormatter.__init__. Every other formatter method writes through self.write.
- **c14** (files `src/click/types.py`): In src/click/types.py, BadParameter is raised only by ParamType.fail. A convert method reports bad input by calling self.fail(message, param, ctx).
- **c15** (files `src/click/types.py`): In src/click/types.py, a function that calls open_stream registers the result with ctx.call_on_close after it, so a file a parameter opened is closed or flushed when the context ends.

### Architecture groups

- CLI (click): 338 entry points, code under `tests/` (details in `tests/CLAUDE.md`)
- CLI (console-script) · examples/aliases: 1 entry point, code under `examples/aliases/` (details in `examples/aliases/CLAUDE.md`)
- CLI (console-script) · examples/colors: 1 entry point, code under `examples/colors/` (details in `examples/colors/CLAUDE.md`)
- CLI (console-script) · examples/completion: 1 entry point, code under `examples/completion/` (details in `examples/completion/CLAUDE.md`)
- CLI (console-script) · examples/complex: 1 entry point, code under `examples/complex/` (details in `examples/complex/CLAUDE.md`)
- CLI (console-script) · examples/imagepipe: 1 entry point, code under `examples/imagepipe/` (details in `examples/imagepipe/CLAUDE.md`)
- CLI (console-script) · examples/inout: 1 entry point, code under `examples/inout/` (details in `examples/inout/CLAUDE.md`)
- CLI (console-script) · examples/naval: 1 entry point, code under `examples/naval/` (details in `examples/naval/CLAUDE.md`)
- CLI (console-script) · examples/repo: 1 entry point, code under `examples/repo/` (details in `examples/repo/CLAUDE.md`)
- CLI (console-script) · examples/termui: 1 entry point, code under `examples/termui/` (details in `examples/termui/CLAUDE.md`)
- CLI (console-script) · examples/validation: 1 entry point, code under `examples/validation/` (details in `examples/validation/CLAUDE.md`)
- Library: 46 entry points, code under `src/click/` (details in `src/click/CLAUDE.md`)
- Scripts: 4 entry points, code under `.github/workflows/` (details in `.github/workflows/CLAUDE.md`)
- 270 entry points are in no group with a folder of its own and are not listed in any file (`vibegraph brief <entry point>` gives one).
<!-- vibegraph:end -->

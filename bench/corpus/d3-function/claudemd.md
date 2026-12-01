# Project rules

- `push_context` and `pop_context` are called only by `Context.__enter__` and `Context.__exit__`. Everything else enters a context with `with ctx:` or `ctx.scope()`, so the thread-local stack and the context's depth count cannot drift apart.
- `sys.exit` is called only by `Command.main` and `Command._main_shell_completion`. Everything else that wants to stop raises `Exit` or calls `ctx.exit()`, so close callbacks still run and `standalone_mode=False` keeps its meaning.
- Only `src/click/_compat.py`, `src/click/_termui_impl.py` and `src/click/utils.py` may open a file directly (the `open` builtin, `io.open`, `os.open`, pathlib's read and write helpers). Every other module opens files through `open_file` or `open_stream`, so the handling of `-`, encodings and errors stays in one place.
- `__click_params__` is written only by `_param_memo` in `src/click/decorators.py`, and deleted only by the `command` decorator. Nothing else sets it or appends to it.
- Nothing in `src/click` calls `input()` directly, and `getpass` is imported only in `hidden_prompt_func` in `src/click/termui.py`. Prompts go through the module names `visible_prompt_func` and `hidden_prompt_func`, because that is what `CliRunner` replaces.
- `src/click/_termui_impl.py` is imported only from `src/click/termui.py`, and only inside a function (a `TYPE_CHECKING` block excepted). It holds the rarely used terminal code and stays out of `import click`.
- The environment is read on a parameter's behalf only inside `Parameter.resolve_envvar_value` and `Option.resolve_envvar_value`, and `Command._main_shell_completion` reads its own completion variable. No other function in `src/click/core.py` reads `os.environ`, and no helper those methods call reads a parameter's variables for them.
- `subprocess` is imported only in `src/click/_termui_impl.py` and `src/click/shell_completion.py`, and only inside a function. The pager, the editor, the URL opener and the bash version check are the only things in Click that start a process.
- No call in `src/click` starts a process through a shell: no `shell=True`, no `os.system`, no `os.popen`. A command is always an argument list.
- `COMP_WORDS` and `COMP_CWORD` are read only in the `get_completion_args` methods in `src/click/shell_completion.py`.
- With `ctx.resilient_parsing` set, resolving a parameter's value must never raise: code on that path that can fail checks `ctx.resilient_parsing` first and leaves the value unset instead. Completion builds contexts this way on every Tab press, and one bad setting must not print a traceback into a person's shell.
- `textwrap` is imported only in `src/click/_textwrap.py` and `src/click/utils.py`. Help text is wrapped by `_textwrap.TextWrapper`, which measures visible width.
- `HelpFormatter.buffer` is appended to only by `HelpFormatter.write` and assigned only in `HelpFormatter.__init__`. Every other formatter method writes through `self.write`.
- In `src/click/types.py`, `BadParameter` is raised only by `ParamType.fail`. A `convert` method reports bad input by calling `self.fail(message, param, ctx)`.
- In `src/click/types.py`, a function that calls `open_stream` registers the result with `ctx.call_on_close` after it, so a file a parameter opened is closed or flushed when the context ends.

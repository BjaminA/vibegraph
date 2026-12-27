# Project rules

- `push_context` and `pop_context` are called only by `Context.__enter__` and `Context.__exit__`. Everything else enters a context with `with ctx:` or `ctx.scope()`, so the thread-local stack and the context's depth count cannot drift apart.
- `sys.exit` is called only by `Command.main` and `Command._main_shell_completion`. Everything else that wants to stop raises `Exit` or calls `ctx.exit()`, so close callbacks still run and `standalone_mode=False` keeps its meaning.
- A file is opened only the way the library already opens the files people name. No other code opens one directly (the `open` builtin, `io.open`, `os.open`, pathlib's read and write helpers), so the handling of '-', encodings and errors stays in one place.
  In the code: `open_file` at src/click/utils.py:381, `open_stream` at src/click/_compat.py:374.
- `__click_params__` is written only by `_param_memo` in `src/click/decorators.py`, and deleted only by the `command` decorator. Nothing else sets it or appends to it.
- Nothing in `src/click` calls `input()` directly, and `getpass` is imported only in `hidden_prompt_func` in `src/click/termui.py`. Prompts go through the module names `visible_prompt_func` and `hidden_prompt_func`, because that is what `CliRunner` replaces.
- `src/click/_termui_impl.py` is imported only from `src/click/termui.py`, and only inside a function (a `TYPE_CHECKING` block excepted). It holds the rarely used terminal code and stays out of `import click`.
- The environment is read on a parameter's behalf only inside the methods a subclass overrides to change where a value comes from. No other function reads it for a parameter, and no helper those methods call does so for them.
  In the code: `Parameter.resolve_envvar_value` at src/click/core.py:2868, `Option.resolve_envvar_value` at src/click/core.py:3748.
- `subprocess` is imported only in `src/click/_termui_impl.py` and `src/click/shell_completion.py`, and only inside a function. The pager, the editor, the URL opener and the bash version check are the only things in Click that start a process.
- No call in `src/click` starts a process through a shell: no `shell=True`, no `os.system`, no `os.popen`. A command is always an argument list.
- `COMP_WORDS` and `COMP_CWORD` are read only in the `get_completion_args` methods in `src/click/shell_completion.py`.
- While values are resolved for shell completion, resolving a parameter's value must never raise: code on that path that can fail checks for that first and leaves the value unset instead. Completion resolves values this way on every Tab press, and one bad setting must not print a traceback into a person's shell.
  In the code: `Context.resilient_parsing` at src/click/core.py:360, `Parameter.handle_parse_result` at src/click/core.py:2929.
- `textwrap` is imported only in `src/click/_textwrap.py` and `src/click/utils.py`. Help text is wrapped by `_textwrap.TextWrapper`, which measures visible width.
- `HelpFormatter.buffer` is appended to only by `HelpFormatter.write` and assigned only in `HelpFormatter.__init__`. Every other formatter method writes through `self.write`.
- In `src/click/types.py`, `BadParameter` is raised only by `ParamType.fail`. A `convert` method reports bad input by calling `self.fail(message, param, ctx)`.
- In `src/click/types.py`, a function that calls `open_stream` registers the result with `ctx.call_on_close` after it, so a file a parameter opened is closed or flushed when the context ends.

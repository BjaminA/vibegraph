<!-- vibegraph:begin hash=13181b1f65bd1013 text=623976962beb273a -->
## `src/click/`: derived from the code by VibeGraph

Written by `vibegraph readme sync` for the code under `src/click/`. The stated rules are in the top-level `CLAUDE.md`. Do not edit between the markers.

### Library

Entry points (39):

- `src/click/_compat.py` `get_best_encoding` (public_api): Returns the default stream encoding if not found.
- `src/click/_compat.py` `get_text_stderr` (public_api): def get_text_stderr(encoding=None, errors=None)
- `src/click/_compat.py` `isatty` (public_api): def isatty(stream)
- `src/click/_compat.py` `open_stream` (public_api): def open_stream(filename, mode="r", encoding=None, errors="strict", atomic=False)
- `src/click/_compat.py` `should_strip_ansi` (public_api): def should_strip_ansi(stream=None, color=None)
- `src/click/_compat.py` `strip_ansi` (public_api): def strip_ansi(value)
- `src/click/_compat.py` `term_len` (public_api): def term_len(x)
- `src/click/_termui_impl.py` `Editor` (public_api)
- `src/click/_termui_impl.py` `ProgressBar` (public_api)
- `src/click/_termui_impl.py` `get_pager_file` (public_api): Context manager.
- `src/click/_termui_impl.py` `open_url` (public_api): def open_url(url, wait=False, locate=False)
- `src/click/_textwrap.py` `TextWrapper` (public_api): ``textwrap.TextWrapper`` variant that measures widths by visible
- `src/click/exceptions.py` `Abort` (public_api): An internal signalling exception that signals Click to abort.
- `src/click/exceptions.py` `BadArgumentUsage` (public_api): Raised if an argument is generally supplied but the use of the argument
- `src/click/exceptions.py` `BadOptionUsage` (public_api): Raised if an option is generally supplied but the use of the option
- `src/click/exceptions.py` `BadParameter` (public_api): An exception that formats out a standardized error message for a
- `src/click/exceptions.py` `ClickException` (public_api): An exception that Click can handle and show to the user.
- `src/click/exceptions.py` `Exit` (public_api): An exception that indicates that the application should exit with some
- `src/click/exceptions.py` `FileError` (public_api): Raised if a file cannot be opened.
- `src/click/exceptions.py` `MissingParameter` (public_api): Raised if click required an option or argument but it was not
- `src/click/exceptions.py` `NoArgsIsHelpError` (public_api)
- `src/click/exceptions.py` `NoSuchCommand` (public_api): Raised if Click attempted to handle a command that does not exist.
- `src/click/exceptions.py` `NoSuchOption` (public_api): Raised if Click attempted to handle an option that does not exist.
- `src/click/exceptions.py` `UsageError` (public_api): An internal exception that signals a usage error.  This typically
- `src/click/formatting.py` `join_options` (public_api): Given a list of option strings this joins them in the most appropriate
- `src/click/globals.py` `get_current_context` (public_api): Returns the current click context.  This can be used as a way to
- `src/click/globals.py` `pop_context` (public_api): Removes the top level from the stack.
- `src/click/globals.py` `push_context` (public_api): Pushes a new context to the current stack.
- `src/click/globals.py` `resolve_color_default` (public_api): Internal helper to get the default value of the color flag.  If a
- `src/click/shell_completion.py` `CompletionItem` (public_api): Represents a completion value and metadata about the value. The
- `src/click/shell_completion.py` `shell_complete` (public_api): Perform shell completion for the given CLI program.
- `src/click/termui.py` `confirm` (public_api): Prompts for confirmation (yes/no question).
- `src/click/termui.py` `prompt` (public_api): Prompts a user for input.  This is a convenience function that can
- `src/click/termui.py` `style` (public_api): Styles a text with ANSI styles and returns the new string.  By
- `src/click/testing.py` `CliRunner` (public_api): The CLI runner provides functionality to invoke a Click command line
- `src/click/types.py` `convert_type` (public_api): Find the most appropriate :class:`ParamType` for the given Python
- `src/click/utils.py` `echo` (public_api): Print a message and newline to stdout or a file. This should be
- `src/click/utils.py` `format_filename` (public_api): Format a filename as a string for display. Ensures the filename can be
- `src/click/utils.py` `make_str` (public_api): Converts a value into a valid string.

Calls not resolved statically on its threads, by the file they are written in:

- `src/click/_compat.py`: 14 dynamic, 2 unresolved
- `src/click/_termui_impl.py`: 37 dynamic, 0 unresolved
- `src/click/_textwrap.py`: 17 dynamic, 0 unresolved
- `src/click/_winconsole.py`: 5 dynamic, 0 unresolved
- `src/click/exceptions.py`: 1 dynamic, 0 unresolved
- `src/click/formatting.py`: 2 dynamic, 0 unresolved
- `src/click/parser.py`: 1 dynamic, 0 unresolved
- `src/click/shell_completion.py`: 4 dynamic, 0 unresolved
- `src/click/termui.py`: 17 dynamic, 2 unresolved
- `src/click/testing.py`: 16 dynamic, 2 unresolved
- `src/click/types.py`: 0 dynamic, 1 unresolved
- `src/click/utils.py`: 8 dynamic, 0 unresolved

### Stated rules with places in this folder

- c1: `push_context` at src/click/globals.py:44, `pop_context` at src/click/globals.py:49
<!-- vibegraph:end -->

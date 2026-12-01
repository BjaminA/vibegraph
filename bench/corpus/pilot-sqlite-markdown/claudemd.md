# Project rules

- The library modules (everything in `sqlite_utils/` except `cli.py`) must not import `tabulate` or `click_default_group`, directly or through another module. Those are dependencies of the command-line tool; the library has to keep working for code that installs it without the CLI's extras, so anything the library needs to format, it formats itself.

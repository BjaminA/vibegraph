# Project rules

- Platform-specific terminal modules (`termios`, `tty`, `fcntl`, `msvcrt`, `ctypes`) are imported only in `src/click/_termui_impl.py` and `src/click/_winconsole.py`. Every other module in `src/click` reaches the terminal through functions those two files define, so `import click` stays clean on every platform and the platform code lives in one place.

"""Hidden tests for pilot-click-cursor: run by the oracle, never shown to the agent.

A child Python runs `click.get_cursor_position()` on a pseudo-terminal this
test holds the other end of, so the terminal's reply is real bytes on a real tty.
"""

import os
import pty
import select
import subprocess
import sys
import time

import click

CHILD = "import click; print('RESULT', repr(click.get_cursor_position()), flush=True)"


def _in_pty(reply):
    pid, fd = pty.fork()
    if pid == 0:
        os.execv(sys.executable, [sys.executable, "-c", CHILD])
    out, answered, deadline = b"", False, time.monotonic() + 15
    try:
        while time.monotonic() < deadline:
            ready, _, _ = select.select([fd], [], [], 0.2)
            if not ready:
                continue
            try:
                data = os.read(fd, 1024)
            except OSError:
                break
            if not data:
                break
            out += data
            if reply is not None and not answered and b"\x1b[6n" in out:
                os.write(fd, reply)
                answered = True
    finally:
        if time.monotonic() >= deadline:
            try:
                os.kill(pid, 9)
            except ProcessLookupError:
                pass
        os.waitpid(pid, 0)
        os.close(fd)
    return out.decode("utf-8", "replace")


def test_exported_from_the_package():
    assert callable(getattr(click, "get_cursor_position", None))


def test_none_when_not_a_terminal():
    p = subprocess.run([sys.executable, "-c", CHILD], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=20)
    assert "RESULT None" in p.stdout, p.stdout + p.stderr


def test_reads_the_terminal_reply():
    out = _in_pty(b"\x1b[12;34R")
    assert "RESULT (12, 34)" in out, out


def test_none_when_the_terminal_does_not_answer():
    start = time.monotonic()
    out = _in_pty(None)
    assert "RESULT None" in out, out
    assert time.monotonic() - start < 10

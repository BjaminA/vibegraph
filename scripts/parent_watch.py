"""Stop this process when the one that started it has gone.

A hook that is too slow is ended with SIGKILL, which its child does not see: the
thread extractor went on for minutes, using a core and writing output nobody
would read. This asks once a second who the parent is. When a parent ends, the
system gives its children another one, so a changed answer means it has gone.

POSIX only: on Windows the parent's id never changes. A parent that ended before
start() was called is not noticed.
"""
import os
import threading
import time


def start(every: float = 1.0) -> None:
    """Watch the parent from a daemon thread. Call it only in a program, never on import."""
    if os.name != "posix":
        return
    parent = os.getppid()

    def watch() -> None:
        while os.getppid() == parent:
            time.sleep(every)
        os._exit(1)  # at once: nobody is left to read the output or the reason

    threading.Thread(target=watch, name="parent-watch", daemon=True).start()

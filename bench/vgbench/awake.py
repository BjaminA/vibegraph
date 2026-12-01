"""Keep Windows awake while a sweep runs, when the bench runs under WSL
(2026-11-13: a 3-hour Modern Standby sat inside a run of the h013 sweep, and
10 scored runs in 5 sweeps had slept through one, unrecorded).

A child powershell.exe asks Windows for ES_CONTINUOUS | ES_SYSTEM_REQUIRED and
holds it until it is stopped. That prevents idle sleep only: closing the lid or
pressing the power button still suspends, which is why each run also records
how long it was suspended and a run that slept is discarded and run again
(vgbench/stream.py `suspended`). Off WSL, or with no powershell.exe, it does nothing.
"""

import os
import shutil
import subprocess

HOLD = r"""
Add-Type -Namespace VgBench -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
[VgBench.Power]::SetThreadExecutionState([uint32]"0x80000001") | Out-Null
while ($true) { Start-Sleep -Seconds 60 }
"""


def under_wsl() -> bool:
    if os.environ.get("WSL_DISTRO_NAME"):
        return True
    try:
        return "microsoft" in open("/proc/version").read().lower()
    except OSError:
        return False


class KeepAwake:
    """`with KeepAwake():` around a sweep. `.held` says whether Windows was asked."""

    def __init__(self):
        self.proc, self.held = None, False

    def __enter__(self):
        ps = shutil.which("powershell.exe")
        if under_wsl() and ps:
            self.proc = subprocess.Popen([ps, "-NoProfile", "-NonInteractive", "-Command", HOLD],
                                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            self.held = True
        return self

    def __exit__(self, *exc):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        return False

#!/usr/bin/env python3
"""Runs the tools: the paths are built from a folder and a name."""
import os
import subprocess
import sys
from pathlib import Path

TOOLS = ("fetch.py", "export.py")


def sh(cmd):
    subprocess.run(cmd, check=True)


def run_one(name):
    sh([sys.executable, os.path.join("tools", name)])


def main():
    for tool in TOOLS:
        sh([sys.executable, f"tools/{tool}"])
    run_one("report.py")
    sh([sys.executable, str(Path("tools") / "sync.py")])


if __name__ == "__main__":
    main()

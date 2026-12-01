#!/usr/bin/env python3
"""Runs against a model checkout that lives outside this repository."""
import sys

sys.path.insert(0, "/opt/outside/checkout")

import numpy as np  # noqa: E402
from model.core import Engine  # noqa: E402


def main():
    print(Engine(np.zeros(3)))


if __name__ == "__main__":
    main()

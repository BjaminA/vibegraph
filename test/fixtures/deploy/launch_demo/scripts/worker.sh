#!/usr/bin/env bash
# Work the queue it is given.
set -eu
curl -fsS "https://queue.example.test/$2"

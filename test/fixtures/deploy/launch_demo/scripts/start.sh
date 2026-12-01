#!/usr/bin/env bash
# Start the server on the port it is given.
set -eu
exec node dist/server.js "$@"

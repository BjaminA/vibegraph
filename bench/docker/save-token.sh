#!/usr/bin/env bash
# Saves the subscription token `claude setup-token` prints, for the sandbox.
#   bash bench/docker/save-token.sh
# Read without echo (so it is not in your shell history or on screen), written
# owner-only to ~/.config/vgbench/claude-oauth-token. The harness reads it and
# hands it to each container as CLAUDE_CODE_OAUTH_TOKEN; it never writes it to
# a record. Never commit it, and never paste it into a chat.
set -euo pipefail
dir="${XDG_CONFIG_HOME:-$HOME/.config}/vgbench"
file="$dir/claude-oauth-token"
mkdir -p "$dir"
chmod 700 "$dir"
read -rsp "Paste the token from 'claude setup-token' (input hidden): " token
echo
if [ -z "$token" ]; then echo "nothing pasted; nothing saved" >&2; exit 1; fi
# 2026-11-04: the first pilot's 20 runs all answered "401 Invalid bearer
# token". `read` stops at the first newline, so a token copied from a terminal
# that wrapped it is saved cut short. Say so before saving, never the value.
token="$(printf '%s' "$token" | tr -d '[:space:]')"
case "$token" in
  sk-ant-oat*) ;;
  *) echo "that does not start like a 'claude setup-token' token (sk-ant-oat…); nothing saved" >&2; exit 1 ;;
esac
if [ "${#token}" -lt 90 ] || printf '%s' "$token" | grep -q '[^A-Za-z0-9_-]'; then
  echo "that looks cut short or mangled (${#token} characters, expected about 100, letters, digits, - and _ only)." >&2
  echo "If the terminal wrapped the token, widen the window and copy it again as one line; nothing saved" >&2
  exit 1
fi
umask 177
printf '%s\n' "$token" > "$file"
echo "saved to $file (readable by you only)"

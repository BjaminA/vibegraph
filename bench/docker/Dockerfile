# The bench sandbox (2026-11-04, bench/PROPOSAL.md): one image, four roles.
#   agent   Claude Code on the task in /work; /work and /out are mounted, and an
#           arm's warm /cache and its mods (read-only, CLAUDE_CODE_PLUGIN_DIRS)
#   warm    VibeGraph's parse of /work into /cache, before any session
#   score   the task's oracle on /work, and VibeGraph's check on /parent and /work
#   oracle  the oracle alone, printing its report (bench/calibrate.py)
# Built by build.sh, which packs VibeGraph at this checkout's commit.
FROM node:22-bookworm-slim

ARG CLAUDE_CODE_VERSION
ARG VIBEGRAPH_COMMIT

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates python3 python3-venv procps \
 && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/py
ENV PATH=/opt/py/bin:$PATH
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt

# The platform binary is an optional dependency, so npm skips a failed download
# silently and leaves a stub that fails at launch (2026-11-05: an image built
# that way would have lost every run). build.sh fetches it; the install proves
# itself or the build stops.
COPY claude-native.tgz /tmp/claude-native.tgz
RUN npm install -g --omit=optional /tmp/claude-native.tgz @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
 && rm /tmp/claude-native.tgz && claude --version
COPY vibegraph.tgz /tmp/vibegraph.tgz
RUN npm install -g /tmp/vibegraph.tgz && rm /tmp/vibegraph.tgz

# TypeScript tools for the tasks on TypeScript repositories: a runner for hidden
# scripts, and the repository's own test runner. Nothing of a task is baked in.
RUN mkdir -p /opt/ts-tools && cd /opt/ts-tools && npm init -y >/dev/null \
 && npm install --no-audit --no-fund --save-exact --legacy-peer-deps tsx@4.19.2 vite@7.1.12 vitest@4.1.9 zod@3.23.8 \
 && chown -R node:node /opt/ts-tools
ENV TS_TOOLS=/opt/ts-tools

COPY vgb_hook.py /usr/local/bin/vgb-hook
COPY vgb_tool.py /usr/local/bin/vgb-tool
COPY entry.sh /usr/local/bin/vgb-entry
RUN chmod 755 /usr/local/bin/vgb-hook /usr/local/bin/vgb-tool /usr/local/bin/vgb-entry

# Not root: Claude Code refuses to skip permission prompts as root, and the
# mounted trees belong to the host user. The base image's `node` user is uid
# 1000, the usual WSL user.
USER node
ENV VG_PYTHON=/opt/py/bin/python3 PYTHONDONTWRITEBYTECODE=1 DISABLE_AUTOUPDATER=1
LABEL vgbench.claude_code=${CLAUDE_CODE_VERSION} vgbench.vibegraph=${VIBEGRAPH_COMMIT}
ENTRYPOINT ["/usr/local/bin/vgb-entry"]

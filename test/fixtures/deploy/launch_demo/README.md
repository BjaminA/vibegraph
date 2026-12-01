Synthetic launchers for test:launch-shell (scripts/frontends/launch_scripts.mjs:
a Dockerfile's, a Procfile's and a systemd unit's commands read and edited as
bash, as part of the file).

- Dockerfile: a RUN continued over two lines, a RUN with a `--mount` flag, an
  exec-form ENTRYPOINT (JSON, read as the command line it is, never edited)
  and a shell-form CMD that runs scripts/start.sh (a hop); then, found on
  real Dockerfiles, a continued RUN with a comment line inside it (Docker drops
  the comment and carries on) and a HEALTHCHECK's CMD (a shell command too).
- ops.Dockerfile: a SHELL that is powershell (its RUN is not sh) and an exec
  form with a space inside an element: both skipped, with why.
- docker/Dockerfile.base: no command at all, so it is not read.
- Procfile: two processes; the worker runs scripts/worker.sh (a hop).
- deploy/app.service: ExecStartPre with systemd's `-` prefix, and ExecStart.

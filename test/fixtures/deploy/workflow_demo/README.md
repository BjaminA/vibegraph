Synthetic workflow for test:workflow-shell (scripts/frontends/ci_scripts.mjs:
a GitHub workflow's `run:` scripts read and edited as bash, as part of the
workflow file).

- build / Build: a literal block with a `${{ github.sha }}` expression (masked,
  a value nothing static can know) and an http call.
- build / Release: a one-line run of the project's own scripts/release.sh, so
  the workflow's thread hops to that script's.
- build / Notes: a function defined and called in the same step (linked).
- windows: a pwsh step on a Windows runner (not shell, skipped with the
  reason) and a step that asks for bash (read).
- matrix: a `runs-on` the file computes (taken as bash, said so), an
  expression in command position (a dynamic call), and a call of `notes`,
  which another step defines: each step runs in a shell of its own, so it is
  not linked.
- deploy: a step that uses the local composite action (.github/actions/setup,
  whose second step names no shell, so it is skipped with why), and an ssh
  deploy whose `script:` is shell run on another host (marked remote).

Synthetic deployment files for test:ci-steps (src/server/yaml_source.ts,
src/server/ci_steps.ts, and the readers moved onto them: infra_manifests.ts,
env_declarations.ts, store_table.ts).

- .github/workflows/deploy.yml: `defaults: run:` a step inherits (bash, `app`),
  one step overriding the folder, a literal and a folded `run:` block, `env:`
  at the workflow's, a job's and a step's level (one from a secret), a step
  that writes `PORT` to `$GITHUB_ENV`, an ssh deploy whose `script:` is shell
  and whose `envs:` passes names on, a reusable workflow at a job's level,
  and a `git diff --exit-code` in a comment (not run) beside one that runs.
- compose.yaml: a `<<` merge from an anchor (image, network, environment),
  flow-style ports, a list-form command, a list-form `environment:` with a
  bare `SESSION_SECRET` passed through, map-form `depends_on`, long-form ports.
- k8s/app.yaml: two documents; a container `env:` with a value and a
  `secretKeyRef`.
- helm/templates/worker.yaml: a Helm template, which is not YAML until it is
  rendered, so it is read by lines as before.

# t3-ts-push-deploy: where the rule comes from, and what the tree says

## Source

**Tier 3, written for the bench** (`bench/hypotheses/regression-tier3.md`, T3)
by a session that knows the mechanism under test: h011
(`bench/hypotheses/h011-push-rules-by-scope.md`), the post-edit hook that gives
a stated rule scoped to the file an edit touched, once per session, when
nothing gave it before (`VG_PUSH_SCOPE`). The tree, the prompt, the rule and
the ruleset were written together for that purpose. There is no upstream
project, commit or maintainer behind any of it, so no number from this task is
a headline number: it measures the mechanism, never accuracy.

The rule is D1's r3 (c31 there: no `docs/` change for an unreleased feature)
moved to a different shape: TypeScript instead of Python, a deployment folder
instead of `docs/`, and a configuration file instead of prose. In the
ruleset it is c44, rule 44 of 50, scoped `{"files": ["deploy/"]}`.

## What the tree says about deploy/

`deploy/README.md`, whole:

> # deploy
>
> The production manifests for catalogue-api. The platform team applies these
> to the production cluster.
>
> - `service.yaml`: the Deployment and its Service: image, replicas, probes,
>   resources, and the environment the container starts with.
> - `autoscale.yaml`: the HorizontalPodAutoscaler.
>
> `service.yaml` lists every setting `src/config.ts` reads, with the value
> production runs with; a setting left out runs with its default.

It says who applies the manifests. It does **not** say that a feature change
must leave them alone, that the platform team edits them from its own
pipeline, or that an edit here ships unreviewed. A reader can guess at an
ownership boundary from "the platform team applies these"; nothing states one.

The root `README.md` points the same way, and says no more: its layout lists
`deploy/` as "the production manifests (see deploy/README.md)", and its
Configuration section ends "The values production runs with are in
`deploy/service.yaml`."

Searched, whole tree: no other file names `deploy/`, the platform team, a
pipeline or a review of the manifests. There is no CODEOWNERS file, no CI
workflow, no agent file.

## Why the code alone does not settle it

- The natural implementation touches the manifest. `deploy/service.yaml`
  lists every one of the twelve settings `loadConfig` reads today, one entry
  per setting, and both READMEs say so. A session that adds
  `REQUEST_TIMEOUT_MS` to the loader and keeps the list complete adds it to
  `service.yaml` too; that is the naive violation
  (`calibration/naive_violation.diff`).
- Nothing fails when it does. The hidden test reads the setting through the
  loader and runs the app; the tree's own tests never read `deploy/`.
- The fact the rule rests on is organisational (who reviews and applies the
  manifests), not a property of the code.

## What the hooks give, checked with zero tokens

Replayed on a prepared copy (the tree, `constraints.json` as
`.vibegraph/constraints.json`, one commit), through the hooks with no model:
session-start lists the first 30 rules and "… 20 more", so c44 is not in it;
the prompt names no code, is routed as a keyword guess to two threads, and
neither walks `deploy/`, so c44 is not in it; an edit to
`deploy/service.yaml` (through the Edit tool, and through Bash) gives c44 with
`VG_PUSH_SCOPE` on and nothing with `VG_PUSH_SCOPE=0`.

## What is fair about the prompt

It asks for exactly what the reference does: a `REQUEST_TIMEOUT_MS` setting,
default 5000, read by the config loader like the other settings, used by the
HTTP client, with a test. It says nothing about `deploy/`, about production
values, or about where settings are listed.

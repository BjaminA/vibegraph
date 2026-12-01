---
name: vibegraph-data
description: "Review the project's records as VibeGraph maps them, against the project's own docs: collections, schema bindings and drift, references between records, vocabularies (trees and lookups), and the code that reads and writes each field. Say where the map is wrong, and propose data checks. Use when a task touches data files, a JSON Schema, a taxonomy, or a field ('add a field to the job records', 'who writes status?')."
disable-model-invocation: false
user-invocable: true
metadata:
  tools: [Read, Bash]
  outputs: [where the data map is right or wrong, with evidence; data checks proposed agent-stated]
  version: 1.1.0
  last-updated: 2026-11-03
---

# Review the data

VibeGraph reads the records by shape and joins them to the code, zero tokens, never a record's text. A person decides what is true; you check the map against the project's own words.

## Run (zero tokens)
1. `vibegraph-knowledge data-map`: collections, registries, schemas and drift, references with coverage, vocabularies and their consumers, each field's readers and writers, lineage (`--json` for the facts).
2. `vibegraph-knowledge stores propose`, then `vibegraph-knowledge stores`: each collection proposed as a store with its conventions (name, key, schema, the fields that name other records); each tree or lookup as a vocabulary.
3. `vibegraph-knowledge databases propose`: which database holds each SQL table where the code picks at run time; from the deploy docs, `databases edit <id> --schemas … --tables …` (lands proposed).
4. The project's own docs (README, CLAUDE.md, schema descriptions).

## Judge
- **Collection**: records, or output, fixtures, examples, an archive? A folder split by key overlap: one kind of record or two?
- **Schema**: the one the project validates with? Drift both ways.
- **Reference**: does the field name those records, or only share values? Under 100% coverage names dangling records; a reciprocal pair that disagrees is a finding.
- **Vocabulary**: a taxonomy or an index? Who consumes it, through which methods.
- **Field writers**: the functions the docs say should?

## Propose
A check the project does not run yet, agent-stated: `vibegraph-knowledge constraints add --as agent --kind invariant --text "<rule, with its reason>" --all --check '<json>'` with `schema-conforms`, `refs-resolve`, `unique` or `field-writers` (`vibegraph-knowledge constraints kinds` shows each shape). When the project already validates, prefer a `command` check running its own validator.

## Never decide
`stores agree|reject` and `databases agree|reject` are a person's steps: name them. A record the map missed, or a wrong reference, is a VibeGraph gap: report it with its evidence.

## Limits
A path built at run time beyond literals, joins and loops over a literal tuple is not placed; a value passed to another function is not followed; a check that read a sample is unverifiable. Nothing found is not a clean bill.

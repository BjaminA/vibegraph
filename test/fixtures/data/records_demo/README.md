Synthetic records for test:data-map (src/server/data_map.ts).

- records/orgs: bound to records/schema/org.schema.json by `$schema`; one
  `kind` outside the schema's enum, a required `founded` nobody has, and a
  `services` list with one dangling name (svc-gone)
- records/services: `provider` names an org (one each), the reverse of
  `services`
- records/jobs: `employer` is a typed `{type, ref}` link
- settings.json: one config file, not a collection; logs/events.jsonl: one
  JSONL file, a collection
- records/people/<handle>/: one folder per record, so `profile.json` and
  `notes.json` are a collection each, keyed by the folder; `extra.json` is in
  one folder only and is not a collection; `org` names an org
  `links.json` in each folder is an array of records (`to` names an org)
- records/_kinds.json, records/_tags.json: single registries, each with its
  own schema, so not a collection; records/roles.json beside them is an
  array of records, a collection of its own
- out/ beside package.json: a build's output, left out
- records/events/*.yml: YAML records bound to records/schema/event.schema.json
  by their `yaml-language-server` modeline; one `level` outside its enum;
  `org` names an org
- records/feed.yaml: one YAML stream of three documents, a collection of its own
- records/plans/*.toml: TOML records; `start` is a date, `owner` names an org
- deploy/k8s/*.yaml: Kubernetes manifests, deployment and not records

The `name`, `title`, `note` and `summary` values contain the words "private text": the test
asserts that no record's text reaches the map.

// Every check shape a drafted rule may carry, each with when to use it
// (2026-10-30, a field review: the draft prompt offered four of the grammar's
// verbs, so a rule that `layer` or `guards` fits got the nearest wrong one, or
// none). One table: the prompt reads it, and test:rule-relevance holds it to
// every verb the grammar and the Run 1 registry know.

export interface CheckMenuItem { rule: string; shape: string; useWhen: string }

export const CHECK_MENU: CheckMenuItem[] = [
  // 2026-11-03: the optional fields are in the shape, or a reader never learns them (a field review asked for
  // `runsIn`, which had shipped days before and appeared in no shape here)
  { rule: "import-only", shape: `{"rule":"import-only","tool":"<tool>","files":["<file or folder/>"],"symbols?":["<a name imported from it, never a module path>"],"runsIn?":"browser|server","allowTests?":true,"scope?":"function"}`, useWhen: "only some files may use a library or driver (a funnel); `symbols` when the rule is about some of the NAMES it exports (a submodule goes in `tool`: `mcp.types`), `runsIn` when only code running there is held to it; an empty `files` forbids it everywhere, test files too, so add `allowTests` when the rule is about library code" },
  { rule: "callers-only", shape: `{"rule":"callers-only","target":"<function or lib.fn>","files":["<file or folder/>"]}`, useWhen: "only some files may call a function" },
  { rule: "calls-through", shape: `{"rule":"calls-through","target":"<function>","through":"<function>"}`, useWhen: "every function that calls target also calls through (the order is not checked)" },
  { rule: "guards", shape: `{"rule":"guards","target":"<function>","guard":"<function>"}`, useWhen: "every call to target sits behind a test of guard" },
  { rule: "always-with", shape: `{"rule":"always-with","target":"<function>","with":"<function>"}`, useWhen: "a call to target always comes with a call to with in the same function" },
  { rule: "precedes", shape: `{"rule":"precedes","before":"<function>","writes":"<path glob>"}`, useWhen: "every file write under a path comes after a call to a function (archive, validate or lock before writing)" },
  { rule: "command", shape: `{"rule":"command","run":"<the project's own command>","when":["<path glob>"]}`, useWhen: "the project already runs a validator for it (a schema check, a lint); it runs only once a person ratifies the rule" },
  { rule: "role-only", shape: `{"rule":"role-only","role":"http-client","files":["<file or folder/>"]}`, useWhen: "a whole class of boundary goes through these files (role http-client, db, process, model-api, …): prefer it to one function when the rule names the class" },
  { rule: "env-declared", shape: `{"rule":"env-declared","in":[".env.example"]}`, useWhen: "every environment variable the code reads is declared, by name, in these files (.env itself is never read)" },
  { rule: "append-only", shape: `{"rule":"append-only","files":["<file or folder/>"]}`, useWhen: "files that only grow: logs, ledgers, applied migrations" },
  { rule: "generated-by", shape: `{"rule":"generated-by","outputs":"<path glob>","by":["<generator file>"],"inputs":["<path glob>"]}`, useWhen: "generated output (dist/, codegen, snapshots) written only by its generator, and regenerated when its inputs change" },
  { rule: "schema-conforms", shape: `{"rule":"schema-conforms","collection":"<data map collection or registry file>","schema":"<schema file, optional>"}`, useWhen: "every record of a collection validates against a JSON Schema (prefer a command check when the project already runs its own validator)" },
  { rule: "refs-resolve", shape: `{"rule":"refs-resolve","collection":"<collection>","field":"<field or a.b>","to":"<collection>"}`, useWhen: "every value of a field names a record of another collection" },
  { rule: "unique", shape: `{"rule":"unique","collection":"<collection>","field":"<field>"}`, useWhen: "no two records of a collection share a field's value" },
  { rule: "field-writers", shape: `{"rule":"field-writers","collection":"<collection>","field":"<field>","by":["<file, folder/ or function>"]}`, useWhen: "only these files or functions may change a field of a collection's records" },
  { rule: "payload-keys", shape: `{"rule":"payload-keys","target":"<function called>","require":["<key>"]}`, useWhen: "every call must send (require) or must not send (forbid) these keys" },
  { rule: "layer", shape: `{"rule":"layer","files":["<folder/>"],"mayImport":["<folder/ or package>"],"siblings?":false,"allowTests?":true}`, useWhen: "a folder may import only from these folders or packages; `allowTests` when its test files may import anything (a test framework is an import too)" },
  { rule: "writers-only", shape: `{"rule":"writers-only","zone":"<data zone>","files":["<file or folder/>"]}`, useWhen: "only these files write a data zone (the data-zones lens names them)" },
  { rule: "single-writer", shape: `{"rule":"single-writer","writes":["<write function>"],"zone":"<zone>","by":["<function or file>"]}`, useWhen: "one place writes a store's zone or document family" },
  { rule: "id-scheme", shape: `{"rule":"id-scheme","family":"<family>","producers":["<function>"],"writes":["<write function>"]}`, useWhen: "a family's ids come only from these producers" },
  { rule: "writer-subset", shape: `{"rule":"writer-subset","zone":"<declared zone>","roles":["<role>"]}`, useWhen: "the project declares its topology, and only these roles may write a zone" },
  { rule: "no-write", shape: `{"rule":"no-write","zone":"<declared zone>","principal":"<principal>"}`, useWhen: "the project declares its topology, and a principal never writes a zone" },
  { rule: "runs-through", shape: `{"rule":"runs-through","scripts":["<script>"],"through":"<dispatcher file>"}`, useWhen: "these scripts are run only through the dispatcher (a metered or audited path)" },
  { rule: "broker-allows", shape: `{"rule":"broker-allows","broker":"<npm scope or client package>","commands":["<command name>"]}`, useWhen: "a platform service that starts the command a client hands it is handed only these names (never an interpreter such as bash)" },
  { rule: "not-in-loop", shape: `{"rule":"not-in-loop","target":"<function>"}`, useWhen: "a round trip (a call, or a role such as db) never sits in a loop on a thread" },
  { rule: "handles-failure", shape: `{"rule":"handles-failure","scope":"files"}`, useWhen: "every except / catch in the rule's files raises, returns, reports or names what it expects" },
  { rule: "annotated", shape: `{"rule":"annotated","at":"entry-point"}`, useWhen: "an entry point's parameters carry types" },
  { rule: "co-changes", shape: `{"rule":"co-changes","when":"<file or folder/>","require":"<file or folder/>"}`, useWhen: "a change to one file ships with a change to another (advice only; it reads a change, so it answers inside a run or with `check --git <range>`, and reads unverifiable on the code alone)" },
];

/** The menu as the draft prompt's lines. */
export function checkMenuLines(): string[] {
  return CHECK_MENU.map((m) => `- ${m.shape}: ${m.useWhen}`);
}

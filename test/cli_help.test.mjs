// The help text, read the way other tools read it: `<command> --help` cuts
// one command's entry out of the general help, from its own line to the next
// command's. An entry written inside another command's option list therefore
// takes the options below it. From 0.65.0 to 0.67.0 `readme sync` sat inside
// `init`'s options, so `init --help` stopped at --readme and `readme --help`
// claimed --hooks and --windows; the same fault gave `config` the three
// --skill options and `explain` the description of `databases`.
//
//   npm run test:cli-help
import "./helpers/private_tmp.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CLI = join(ROOT, "scripts", "cli", "main.mjs");
const help = (...args) => {
  const r = spawnSync(process.execPath, [CLI, ...args, "--help"], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
/** The options an entry lists: the indented lines that start with `--`. */
const options = (text) => text.split("\n").map((l) => /^ {6}(--[a-z-]+)/.exec(l)?.[1]).filter(Boolean);

const INIT_OPTIONS = ["--readme", "--hooks", "--windows", "--remove-hooks", "--mod", "--remove-mod", "--host", "--skill", "--skills", "--remove-skill"];

test("init --help lists every init option, --hooks and --windows among them", () => {
  assert.deepEqual(options(help("init")), INIT_OPTIONS);
});

test("readme --help is the readme sync entry, with no option of init's", () => {
  const text = help("readme");
  assert.match(text, /readme sync \[<root>\]/);
  assert.deepEqual(options(text), []);
  assert.doesNotMatch(text, /--hooks|--windows/);
});

test("config --help does not claim init's --skill options", () => {
  assert.deepEqual(options(help("config")), []);
});

test("the description of databases is under databases, not under explain", () => {
  assert.match(help("databases"), /which database each table lives in/);
  assert.doesNotMatch(help("explain"), /which database each table lives in/);
});

test("in the general help, init's options follow init and readme sync follows them", () => {
  const lines = help().split("\n");
  const at = (re) => lines.findIndex((l) => re.test(l));
  const init = at(/^ {2}\S+ init \[<root>\]/), readme = at(/^ {2}\S+ readme sync /), hook = at(/^ {2}\S+ hook install /);
  assert.ok(init >= 0 && init < readme && readme < hook, `init ${init}, readme sync ${readme}, hook install ${hook}`);
  assert.deepEqual(options(lines.slice(init, readme).join("\n")), INIT_OPTIONS);
});

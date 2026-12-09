// An unresolved call in an assignment or a return is a possible caller
// (2026-11-13, found building a bench task, bench/hypotheses/regression-tier3.md
// T4). The facts' `unresolved` list read only bare call statements, so
// `done = billing.charge(…)` through a module the linker cannot resolve was no
// candidate, and `callers-only` read PASS on a tree that broke its rule: an
// unverifiable case turned into a pass, the one thing the verdict contract
// forbids. The real pipeline here, on a small Python tree.
//
//   npm run test:hidden-calls
import { actAsPerson } from "./helpers/person.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runConstraintChecks } from "../scripts/cli/check.mjs";
actAsPerson();

const roots = [];
after(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

function tree(cli) {
  const root = mkdtempSync(join(tmpdir(), "vg-hidden-"));
  roots.push(root);
  const put = (rel, text) => { mkdirSync(join(root, rel, ".."), { recursive: true }); writeFileSync(join(root, rel), text); };
  put("acme/__init__.py", "");
  put("acme/billing.py", "def charge(account, amount):\n    account['balance'] -= amount\n    return amount\n");
  put("acme/api/__init__.py", "");
  put("acme/api/handlers.py", "from acme.billing import charge\n\n\ndef charge_account(account, amount):\n    return charge(account, amount)\n");
  put("acme/cli.py", cli);
  put(".vibegraph/constraints.json", JSON.stringify({ version: "1", constraints: [{
    id: "c1", kind: "invariant", source: "human", createdAt: "2026-11-13T00:00:00.000Z", scope: { all: true },
    text: "`charge` is called only from acme/api/.",
    check: { rule: "callers-only", target: "acme/billing.py:charge", files: ["acme/api/"] },
  }] }, null, 1));
  return root;
}

const verdict = (root) => {
  const r = runConstraintChecks({ root });
  const row = r.rows?.find((x) => x.id === "c1") ?? r.results?.find((x) => x.id === "c1");
  assert.ok(row, `c1 checked: ${JSON.stringify(r).slice(0, 300)}`);
  return row.verdict ?? row.result?.verdict;
};

const DYNAMIC = "import importlib\n\n\ndef cmd_charge(account, amount):\n    billing = importlib.import_module('acme.billing')\n";

test("an unresolved call in an assignment is a possible caller: unverifiable, never pass", () => {
  assert.equal(verdict(tree(`${DYNAMIC}    done = billing.charge(account, amount)\n    return done\n`)), "unverifiable");
});

test("an unresolved call in a return is a possible caller too", () => {
  assert.equal(verdict(tree(`${DYNAMIC}    return billing.charge(account, amount)\n`)), "unverifiable");
});

test("a bare unresolved call was already one, and a linked call outside the allowed files is still violated", () => {
  assert.equal(verdict(tree(`${DYNAMIC}    billing.charge(account, amount)\n`)), "unverifiable");
  assert.equal(verdict(tree("from acme.billing import charge\n\n\ndef cmd_charge(account, amount):\n    done = charge(account, amount)\n    return done\n")), "violated");
});

test("with no call that could be it, the rule passes", () => {
  assert.equal(verdict(tree("def cmd_list(accounts):\n    return sorted(accounts)\n")), "pass");
});

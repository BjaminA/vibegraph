---
name: vibegraph-promise
description: "Use when fixing a bug, before building a feature, or to find what a new project owes its users, in anything a person sees, pays for, signs in to or relies on. Names the promise to that person that broke before reading the code, fixes the result and not only the one case, then looks for the same broken promise elsewhere. Skip typos, styling and dependency bumps."
---

# Keep the promise

A bug is a promise to a person that the code broke. Four ways to fail someone:

- **wrong**: told something that is not true
- **lost**: lost work, money or data, or paid for nothing
- **stuck**: left with no answer and no next step
- **exposed**: seen, or acted for, by someone who should not

`vibegraph-knowledge promise` holds this project's intent and promises.

## Fixing a bug

1. **Name it before you read the code.** What did the person get, and what should
   they have got? Which of the four?
2. **Choose, then record, before you change anything.** Run `promise pick`. Choose
   at most 3 this bug breaks, by meaning; often none. Then `promise match --bug "…"
   --verdict named --promise p3`. `named`: that promise alone calls this wrong;
   `near`: the code could keep it and still have this bug; else `missed`.
3. **Fix the result it prints**, by every route; test both. A written decision
   outranks a promise: never overturn one, say they disagree.
4. **Look for the same mistake elsewhere**: `same mistake`, `safe,
   because …` or `cannot tell`, with file and line. Where it breaks the same promise,
   fix it too, and say so. Anything else, or a large change: report it, do not fix it.
5. **Propose what was missing** (`near`, `missed`): `promise add … --from-bug`, at most 2.
6. `promise close --id … --commit … --siblings <n>`.

## Building a feature

1. **Before you write code**: `promise pick --feature`. Choose at most 3 your build
   could break, in what it adds or changes; often none.
2. `promise owes p3,p7` prints what the request leaves out. Build that in too.
3. Test the case that would break each, and report what you added beyond the request.

## Starting on a project

Draft the intent from its documents; the person writes it: `promise intent "…"`.
`promise gaps`: where nothing is written; `promise ask`: the entry points most
used. `promise wide` before you `promise add` what a document or person says, with
`--quote` and `--ref`; the rest are questions.

## Before you say one holds

Try to break it:

- **It fails or times out**: is that reported, or swallowed and called done?
- **It is retried**: is every try counted and paid for, and the result sent once?
- **It stops halfway**: what was spent or changed, and not recorded?
- **It runs twice**, or two at once. **Another way in** skips the guard.

`holds` needs the file and line that stops each one. Else say `broken` or `unknown`.

Only a person writes the intent and confirms or drops a promise. Limits on which
code may call which: `/vibegraph-rules`.

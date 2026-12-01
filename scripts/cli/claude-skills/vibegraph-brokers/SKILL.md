---
name: vibegraph-brokers
description: "Read what a command broker is handed where the code does not show the name: the helpers that build the command and the sites no reading reaches, then propose each reading as a claim citing the lines, for a person to agree. A broker is a platform service a client hands named commands to, which starts them on its host. Use when the map's broker box says 'sites through a helper' or 'sites unread', or a broker-allows rule reads unverifiable."
disable-model-invocation: false
user-invocable: true
metadata:
  tools: [Read, Bash]
  outputs: [readings proposed as hands claims, each citing its lines; what was left unread and why]
  version: 1.0.0
  last-updated: 2026-11-02
---

# Read what a broker is handed

VibeGraph reads a broker's command name only where the code shows it. Where a project helper builds the command, it reads the helper's returns and says each name under its condition; which condition holds where the code runs, and what the remaining sites hand, is yours to read. A person decides.

## Run (zero tokens)
1. `vibegraph-knowledge brokers --unread`: each broker, each helper with every name it can return and the condition it sits under (and the environment variables that condition reads), and the sites no reading reaches.
2. `vibegraph-knowledge check`: what each `broker-allows` rule reads now, and why.

## Read
- **A helper**: open it at the line `brokers` gives. Which branch runs where the code is deployed? Look for evidence the project itself gives: a comment saying what ships, a deploy workflow or compose file that sets the variable, a `.env.example`. Never a `.env` file. No evidence: say so, and propose the reading without `--ships`.
- **An unread site**: open it. Does the code hand the broker a command there at all? A list of script names kept for a cache or a menu hands it nothing (`none`). Otherwise follow the value to the call that hands it, and name the command.
- One reading per helper, not per site: a helper's reading covers every site through it.

## Propose
`vibegraph-knowledge claim propose --verb hands --subject <broker box> --object <command|none> (--helper <file:function> | --site <file:line>) [--when "<condition>"] [--ships] --cite <file:line>… --why "<one line>"`
- Cite the line that decides (the branch, the variable, the comment or the deploy line); every cited line is hashed, so an edit makes the reading stale.
- `--ships` only with a cited line saying that condition holds where the code runs.
- A helper whose every return is a literal can only be claimed to hand one of them; the claim is refused otherwise.

## Never decide
`claim agree` and `claim reject` are a person's steps (also the inbox): name them. A proposed reading counts for nothing until a person agrees it.

## Limits
A reading is a person's agreement with what you read, never a fact the code shows; the map labels it so. What the service itself permits is not in the code: do not claim it.

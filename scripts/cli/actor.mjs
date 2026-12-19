// WHO IS RUNNING THIS COMMAND (2026-09-30). The command line treats whoever
// runs it as a person — but a Claude Code session runs these commands too,
// from its own terminal, and would then agree to its own proposals, ratify
// its own spec, set the objective or take the hooks out. Claude Code marks
// every command it runs with CLAUDECODE=1; when that mark is present the
// steps that belong to a person are refused, with where to do them instead,
// and the rest are recorded as a MODEL's (a proposal, an agent-stated rule).
//
// A strong speed bump, not a lock: a session could strip the variable on
// purpose, and a command you type in Claude Code's own `!` shell carries the
// mark too — do your steps in your own terminal, or the Plan panel.

//
// 2026-10-07 (field report) — the mark did not survive the Windows → WSL hop:
// `wsl.exe` passes only what WSLENV lists, so every command a Windows-side
// Claude ran inside WSL looked like a person's. Two changes:
//   - more than one mark: CLAUDECODE, and Claude Code's CLAUDE_CODE_ENTRYPOINT;
//   - a person's step also needs an INTERACTIVE TERMINAL. An agent's tool call
//     runs with no terminal attached, on either side of the hop, whatever its
//     environment says. VG_PERSON_NO_TTY=1 is the escape for a person's own
//     script or CI — setting it from an agent is deliberate circumvention, the
//     same as stripping CLAUDECODE. Tests run under node's test runner count
//     as that escape (NODE_TEST_CONTEXT).

//
// 2026-12-19: more than one agent. Which variables mark a command as an
// agent's is each host's to say (hosts/registry.mjs): Claude Code's two, and
// Codex's CODEX_THREAD_ID, CODEX_SESSION_ID and CODEX_CI. A Codex session ran
// these commands with none of Claude's marks, so it could take a person's
// step and its records read "human".

import { hostMark, DEFAULT_HOST } from "./hosts/registry.mjs";

export function isAgentRun(env = process.env) {
  return hostMark(env) !== null;
}

export const PERSONS_STEP =
  "this is a person's step, and Claude Code is running this command (CLAUDECODE is set). "
  + "Run it in your own terminal, or use the Plan panel in `vibegraph-knowledge view`";

export const NO_TERMINAL =
  "this is a person's step, and no terminal is attached — an agent's tool call looks like this, from Windows or inside WSL. "
  + "Run it in your own terminal (in Git Bash on Windows, through `winpty`), use the Plan panel in `vibegraph-knowledge view`, "
  + "or, in a script of your own, set VG_PERSON_NO_TTY=1";

// 2026-10-26: THE PANE DOOR (/vibegraph-control). The VibeGraph pane beside a
// Claude Code chat runs `inbox agree|reject <id> --via pane` when the person
// presses a button there, with VG_DECISION_VIA=pane in the command's own
// environment and Claude's marks removed. A pane command has no terminal, so
// it is the pane door that lets the press through; Claude's mark still refuses
// it, and either half without the other is refused. A speed bump, like the
// rest: the pane's guard stops this session's model typing the same line.
export const PANE_VIA_ENV = "VG_DECISION_VIA";

export const PANE_ONLY =
  "`--via pane` is what the VibeGraph pane in Claude Code sends with a person's press, together with "
  + `${PANE_VIA_ENV}=pane; one without the other is refused. In your own terminal, leave both out`;

/** The refusal that names the agent running the command and the variable that says so. */
export function personsStepFor(env = process.env) {
  const mark = hostMark(env);
  if (!mark || mark.host === DEFAULT_HOST) return PERSONS_STEP;
  return `this is a person's step, and ${mark.host.label} is running this command (${mark.name} is set). `
    + "Run it in your own terminal, or use the Plan panel in `vibegraph-knowledge view`";
}

/** "pane" when the command is the pane's (flag and marker), "half" when only one is there, else null. */
export function paneDoor(env = process.env, rest = []) {
  const flag = rest.some((a, i) => a === "--via=pane" || (a === "--via" && rest[i + 1] === "pane"));
  const mark = env[PANE_VIA_ENV] === "pane";
  if (!flag && !mark) return null;
  return flag && mark ? "pane" : "half";
}

/** Why a person's step must be refused here, or null when it may run.
 *  `pane`: paneDoor's answer, given only for the steps the pane may take. */
export function personRefusal(env = process.env, io = { stdinTTY: !!process.stdin.isTTY }, opts = {}) {
  if (isAgentRun(env)) return personsStepFor(env);
  if (opts.pane === "half") return PANE_ONLY;
  if (io.stdinTTY || env.VG_PERSON_NO_TTY === "1" || env.NODE_TEST_CONTEXT || opts.pane === "pane") return null;
  return NO_TERMINAL;
}

/** Who a RECORD says made it (2026-10-19, PLAN-M-RULES M4, class 6). The
 *  person's-step refusal above learned the terminal rule; the records did not:
 *  `constraints add`, a plan edit, a spec edit, a claim and a rule change wrote
 *  "human" whenever the mark was absent — and inside WSL a Windows-side
 *  Claude's command has neither mark nor terminal (measured from this
 *  laptop's Claude Code: CLAUDECODE, CLAUDE_CODE_ENTRYPOINT and WSLENV all
 *  unset across wsl.exe, stdin not a terminal). So a model's rule was filed as
 *  a person's, unreviewed and labelled reviewed. Now "human" only where a
 *  person's step could run: one rule for refusing and for recording. */
export function actorOf(env = process.env, io = { stdinTTY: !!process.stdin.isTTY }) {
  return personRefusal(env, io) === null ? "human" : "agent";
}

/** Said when a record is a model's ONLY because no terminal is attached. */
export function actorNote(env = process.env, io = { stdinTTY: !!process.stdin.isTTY }) {
  return !isAgentRun(env) && actorOf(env, io) === "agent"
    ? "(recorded as a model's: no terminal is attached, which is what an agent's tool call looks like on either side of wsl.exe — in a script of your own, set VG_PERSON_NO_TTY=1)"
    : null;
}

/** For `doctor`: inside WSL, does a Windows-side Claude's mark reach us? */
export function wslMarkAdvice(env = process.env) {
  if (!env.WSL_DISTRO_NAME) return null;
  const carried = (env.WSLENV ?? "").split(":").some((v) => v.split("/")[0] === "CLAUDECODE");
  return carried ? null
    : "WSLENV does not carry CLAUDECODE, so a Windows-side Claude's commands here do not say they are Claude's. "
      + "Person-only steps still need your terminal; to mark the rest, run once in Windows: setx WSLENV \"CLAUDECODE/u:%WSLENV%\"";
}

/** The person-only steps, by command. `rest` = the arguments after the command. */
export function personOnlyStep(command, rest) {
  const [sub] = rest;
  const has = (flag) => rest.includes(flag);
  switch (command) {
    case "plan": return ["init", "agree", "close", "reopen", "promote"].includes(sub) ? `plan ${sub}`
      : sub === "drop" && rest[1] === "open" ? "plan drop open"
      : sub === "review" && (has("--agree") || has("--reject")) ? "plan review --agree/--reject"
      // 2026-10-27: the plan scope is agreed by a person before a roadmap
      : sub === "scope" && ["agree", "drop"].includes(rest[1]) ? `plan scope ${rest[1]}` : null;
    case "software": return ["ratify", "remove"].includes(sub) ? `software ${sub}` : null;
    // 2026-10-27: whether a document may be quoted is the person's to say
    case "sources": return ["trust", "distrust"].includes(sub) ? `sources ${sub}` : null;
    // 2026-10-30: which folders are data, generated output, logs or secrets is the person's to say
    case "stores": return ["agree", "reject"].includes(sub) ? `stores ${sub}` : null;
    // 2026-11-03: which database holds which tables is the person's to agree
    case "databases": return ["agree", "reject", "remove"].includes(sub) ? `databases ${sub}` : null;
    // 2026-11-03 (M-DECLARED): what the parser cannot read is the person's to agree
    case "import-roots": case "io-effects": case "schedule": return ["agree", "reject", "remove"].includes(sub) ? `${command} ${sub}` : null;
    // 2026-12-08 (E6): anyone records what a check returned; only a person takes a record away
    case "observe": return sub === "remove" ? "observe remove" : null;
    // 2026-12-08 (E7): a stated fact quoted from a document is the person's to agree
    case "fact": return ["agree", "reject", "remove"].includes(sub) ? `fact ${sub}` : null;
    // 2026-12-09: a stated connection fact (TLS, a check on one edge) is the person's to agree
    case "connection": return ["agree", "reject", "remove"].includes(sub) ? `connection ${sub}` : null;
    // 2026-12-15: what a person must end up with is a person's to say
    case "promise": return ["intent", "confirm", "drop"].includes(sub) ? `promise ${sub}` : null;
    case "scope": return ["ratify", "reject"].includes(sub) ? `scope ${sub}` : null;
    case "inbox": return ["agree", "reject"].includes(sub) ? `inbox ${sub}` : null;
    // 2026-10-08 — deciding the Brief (`brief codebase ratify|reject`)
    // 2026-11-03: drafting on thin evidence anyway (--anyway) is the person's call
    case "brief": return sub === "codebase" && ["ratify", "reject", "reaffirm", "sync"].includes(rest[1]) ? `brief codebase ${rest[1]}`
      : sub === "codebase" && has("--anyway") ? "brief codebase --anyway" : null;
    // 2026-10-08 — an agent proposes a claim; a person agrees or rejects it
    case "claim": return ["agree", "reject"].includes(sub) ? `claim ${sub}` : null;
    // turning the run recorder on or off is a person's opt-in
    case "trace": return ["enable", "disable", "forbid"].includes(sub) ? `trace ${sub}` : null;
    case "constraints": case "constraint": return ["ratify", "remove", "accept", "reject", "waive"].includes(sub) ? `constraints ${sub}`
      : sub === "restore" && (has("--all") || has("--take")) ? "constraints restore" : null;
    case "skills": return ["ratify", "reaffirm", "auto-reaffirm"].includes(sub) ? `skills ${sub}` : null;
    // 2026-10-16 — the project's own direction: the census proposes, a person agrees or drops
    case "direction": return sub === "project" && ["agree", "drop"].includes(rest[1]) ? `direction project ${rest[1]}` : null;
    case "architecture": return has("--ratify") || has("--reject") ? `architecture ${has("--ratify") ? "--ratify" : "--reject"}` : has("--anyway") ? "architecture --anyway" : null;
    // Taking the hooks or skills out is how a session would stop being checked.
    case "hook": return sub === "install" && has("--remove") ? "hook install --remove" : null;
    // taking the pane out also takes out its guard
    case "init": return has("--remove-hooks") || has("--remove-skill") || has("--remove-mod") ? `init ${has("--remove-hooks") ? "--remove-hooks" : has("--remove-skill") ? "--remove-skill" : "--remove-mod"}` : null;
    // 2026-10-22 — letting VibeGraph use the person's GitHub login (github_docs.ts)
    case "setup": return sub === "grant" ? "setup grant" : null;
    // 2026-11-11 — the autonomous mode is a person's to turn on or off, whatever the mode says
    case "autonomous": return ["on", "off"].includes(sub) ? `autonomous ${sub}` : null;
    default: return null;
  }
}

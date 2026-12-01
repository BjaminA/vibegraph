// The shell a LAUNCHER file hands a process (2026-10-30): a Dockerfile's
// RUN / CMD / ENTRYPOINT, a Procfile's process commands, a systemd unit's
// Exec*= lines. Read as part of the file, the ci_scripts.mjs way: character
// ranges the bash frontend parses with everything else blanked, so a node's
// line and column are the file's own. No dependency.
//
//   Dockerfile  shell form read as written (a `\` continuation is bash's too);
//               exec form (`["node", "server.js"]`) is JSON, so its brackets,
//               quotes and commas are blanked where they stand and it reads
//               as the command line it is, read-only (`form: "exec"`). Not
//               read, with why: a heredoc RUN, a SHELL that is not sh, an
//               exec form with a space, quote or escape inside an element, a
//               file with an `# escape=` directive. Named limit: ENTRYPOINT
//               and CMD are read as two commands, while Docker hands CMD to an
//               exec-form ENTRYPOINT as its arguments. An insert into a
//               continued RUN lands only after a line that continues (`\`).
//   Procfile    each `name: command` line's command.
//   systemd     each Exec*= value, its `-@+!:` prefixes blanked; systemd's own
//               command line, read as one (no pipes or redirection there:
//               `note` says so).

const lineAt = (text, offset) => { let n = 1; for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) n++; return n; };
const lines = (text) => { const out = []; let at = 0; for (const l of text.split("\n")) { out.push({ text: l, start: at }); at += l.length + 1; } return out; };
const region = (text, start, end, extra) => ({ start, end, line: lineAt(text, start), endLine: lineAt(text, Math.max(start, end - 1)), ...extra });

export const LAUNCH_HOSTS = {
  dockerfile: /(^|[\\/])((Docker|Container)file([.][\w.-]+)?|[\w.-]+\.(Dockerfile|dockerfile))$/,
  procfile: /(^|[\\/])Procfile([.][\w-]+)?$/,
  systemd: /(^|[\\/])[\w@.-]+\.service$/,
};
export const launchHostOf = (p) => Object.entries(LAUNCH_HOSTS).find(([, re]) => re.test(String(p ?? "")))?.[0] ?? null;

/** { scripts: [{start, end, line, endLine, part, form?}], skipped: [{part, line, reason}] } */
export function launchScripts(host, text) {
  if (host === "dockerfile") return dockerScripts(text);
  if (host === "procfile") return procfileScripts(text);
  if (host === "systemd") return systemdScripts(text);
  return { scripts: [], skipped: [] };
}

function dockerScripts(text) {
  const scripts = [], skipped = [];
  if (/^#\s*escape\s*=/im.test(text.split("\n").slice(0, 5).join("\n"))) return { scripts, skipped: [{ part: "file", line: 1, reason: "an escape directive changes what a backslash means" }] };
  let shell = "sh";
  const ls = lines(text);
  for (let i = 0; i < ls.length; i++) {
    const m = /^\s*([A-Za-z]+)(\s+)/.exec(ls[i].text);
    if (!m || ls[i].text.trimStart().startsWith("#")) continue;
    // the instruction runs to the first line that does not end with a
    // backslash; a comment or blank line inside it is Docker's to drop, and
    // the instruction carries on past it (bash reads such a comment as one too)
    let j = i;
    while (j < ls.length - 1 && /\\\s*$/.test(ls[j].text)) {
      j++;
      while (j < ls.length - 1 && (/^\s*#/.test(ls[j].text) || !ls[j].text.trim())) j++;
    }
    const kw = m[1].toUpperCase();
    let start = ls[i].start + m[0].length;
    const end = ls[j].start + ls[j].text.replace(/\s+$/, "").length;
    let args = text.slice(start, end);
    // HEALTHCHECK [options] CMD <command>: the check Docker runs, a shell command too
    let instruction = kw;
    if (kw === "HEALTHCHECK") {
      const cmd = /(^|\s)CMD\s+/.exec(args);
      if (!cmd) { i = j; continue; }
      start += cmd.index + cmd[0].length; args = text.slice(start, end); instruction = "HEALTHCHECK CMD";
    }
    if (kw === "SHELL") { try { shell = JSON.parse(args)[0] ?? "sh"; } catch { shell = "?"; } }
    else if (kw === "RUN" || kw === "CMD" || kw === "ENTRYPOINT" || kw === "HEALTHCHECK") {
      const part = `${instruction} at line ${i + 1}`, line = i + 1;
      const flags = kw === "HEALTHCHECK" ? "" : /^(--[\w-]+(=\S*)?\s+)*/.exec(args)[0];
      const body = args.slice(flags.length), bodyStart = start + flags.length;
      if (/^\[/.test(body)) {
        let argv = null;
        try { argv = JSON.parse(body); } catch { argv = null; }
        if (!Array.isArray(argv) || !argv.every((a) => typeof a === "string" && /^[^\s"'\\$`;&|<>()]+$/.test(a))) skipped.push({ part, line, reason: "an exec form whose elements are not plain words" });
        else scripts.push(region(text, bodyStart, start + args.length, { part, form: "exec", instruction }));
      } else if (/<<-?\s*["']?\w+/.test(body) && kw === "RUN") skipped.push({ part, line, reason: "a heredoc RUN is not one shell line" });
      else if (!/(^|\/)(ba|da|k|z)?sh$/.test(shell)) skipped.push({ part, line, reason: `the SHELL is ${shell}, not sh` });
      else if (body.trim()) scripts.push(region(text, bodyStart, end, { part, form: "shell", instruction }));
    }
    i = j;
  }
  return { scripts, skipped };
}

function procfileScripts(text) {
  const scripts = [];
  for (const l of lines(text)) {
    const m = /^([\w-]+):\s*/.exec(l.text);
    if (!m || !l.text.slice(m[0].length).trim()) continue;
    scripts.push(region(text, l.start + m[0].length, l.start + l.text.replace(/\s+$/, "").length, { part: m[1] }));
  }
  return { scripts, skipped: [] };
}

function systemdScripts(text) {
  const scripts = [];
  const ls = lines(text);
  for (let i = 0; i < ls.length; i++) {
    const m = /^\s*(Exec(?:Start|StartPre|StartPost|Stop|StopPost|Reload|Condition))\s*=\s*([-@+!:]*)/.exec(ls[i].text);
    if (!m) continue;
    let j = i;
    while (j < ls.length - 1 && /\\\s*$/.test(ls[j].text)) j++;
    const start = ls[i].start + m[0].length, end = ls[j].start + ls[j].text.replace(/\s+$/, "").length;
    if (end > start) scripts.push(region(text, start, end, { part: `${m[1]} at line ${i + 1}`, note: "systemd's own command line, read as a shell command" }));
    i = j;
  }
  return { scripts, skipped: [] };
}

/** Exec form, blanked where it stands: `["node", "server.js"]` → `  node    server.js  `. */
export function execFormAsWords(text) {
  return text.replace(/[[\],"]/g, " ");
}

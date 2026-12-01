// The command lines the pane runs, for ONE machine and project. Written by
// `vibegraph-knowledge init --mod` (scripts/cli/init_mod.mjs) when it installs
// the pane; this copy in the package is a placeholder that runs nothing.
export type Install = {
  /** the package version that wrote it */
  version: string
  /** the project, as the CLI sees it */
  root: string
  /** argv head for a read: this machine's node and CLI (through wsl.exe on Windows) */
  read: readonly string[]
  /** argv head for a decision pressed in the pane: Claude's marks removed, the pane's marker set */
  decide: readonly string[]
  /** set over the environment for a read (a POSIX host: the pinned Python) */
  env: Readonly<Record<string, string>>
  /** set over the environment for a decision (a POSIX host: the marker, the marks blanked) */
  decideEnv: Readonly<Record<string, string>>
  /** where a command runs (a POSIX host); null when the argv says (wsl.exe --cd) */
  cwd: string | null
}

export const INSTALL: Install = { version: '0.0.0', root: '', read: [], decide: [], env: {}, decideEnv: {}, cwd: null }

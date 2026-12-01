// Types for ci_scripts.mjs, read by the TypeScript side (tests; embedded_shell.mjs dispatches).
export interface WorkflowScript { job: string; step: number; name?: string; start: number; end: number; line: number; endLine: number; shell: string; input?: string; action?: string; remote?: true; assumedShell?: true; guessed?: true }
export interface SkippedStep { job: string; step: number; name?: string; input?: string; line: number; reason: string }
export function isWorkflowPath(p: string | null | undefined): boolean;
export function isActionPath(p: string | null | undefined): boolean;
export function workflowScripts(text: string): { scripts: WorkflowScript[]; skipped: SkippedStep[]; on: string[]; uses: Array<{ job: string; step: number; line: number; ref: string }>; composite?: true; error?: string };
export function isMaskedName(name: string | null | undefined): boolean;

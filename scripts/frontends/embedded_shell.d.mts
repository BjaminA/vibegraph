// Types for embedded_shell.mjs, read by the TypeScript side (src/server/source_walk.ts).
export type EmbeddedHost = "github-workflow" | "github-action" | "dockerfile" | "procfile" | "systemd";
export interface EmbeddedScript { start: number; end: number; line: number; endLine: number; part?: string; job?: string; step?: number; input?: string; form?: "shell" | "exec"; shell?: string; action?: string; remote?: true; assumedShell?: true; guessed?: true }
export interface EmbeddedRead { scripts: EmbeddedScript[]; skipped: Array<{ line: number; reason: string; part?: string; job?: string; step?: number }>; on?: string[]; uses?: Array<{ job: string; step: number; line: number; ref: string }>; error?: string }
export function embeddedHostOf(p: string | null | undefined): EmbeddedHost | null;
export function embeddedScripts(host: EmbeddedHost, text: string): EmbeddedRead;
export function embeddedSource(host: EmbeddedHost, text: string, scripts?: EmbeddedScript[]): string;
export function embeddedEditProblem(host: EmbeddedHost, before: string, after: string, line: number): string | null;
export function isMaskedName(name: string | null | undefined): boolean;

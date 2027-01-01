// Types for temp_files.mjs, which src/server/run/sandbox.ts imports.
export function ownedFolder(kind: "run-sandbox" | "changeset", opts?: { dir?: string }): string;
export function sweepAbandoned(opts?: { dir?: string; now?: number }): string[];
export function sweepOnce(): void;

// Types for merge_entries.mjs, which server.ts imports.
export function mergeProjectEntries<T extends { id: string; kind?: string }>(entries: T[], found: Array<T & { metadata?: { upgrades?: string } }>): T[];

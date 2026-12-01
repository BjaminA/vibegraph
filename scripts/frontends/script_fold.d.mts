// Types for script_fold.mjs, read by the TypeScript side (src/server/code_paths.ts).
export interface FoldContext { readonly __fold: true }
export interface FoldNode { id: string; type?: string; parentId?: string | null; [k: string]: unknown }
export function foldContext(files: Record<string, { nodes?: unknown[] } | undefined>): FoldContext;
export function literalValues(ctx: FoldContext | null, file: string, node: FoldNode | null, name: string): string[];
export function foldText(ctx: FoldContext, file: string, node: FoldNode, text: string, fed?: unknown[]): { values: string[]; pieces: string[] };
export function foldedLiterals(ctx: FoldContext, file: string, node: FoldNode): { literals: string[]; skip: Set<string> } | null;

import path from "node:path";

/** The shared cache folder, beside the app unless the deploy says otherwise. */
export function CACHE_DIR(): string {
  return process.env.CACHE_DIR || path.join(process.cwd(), "output_cache");
}

// Scripts whose cached output a page may refresh: a list of names, never run from here.
const REFRESHABLE = ["scripts/rollup.sh"];

export function isRefreshable(script: string) {
  return REFRESHABLE.includes(script);
}

// ONE answer to "which module does this Python import mean" (2026-11-03).
//
// A field review on a Python research platform found two import graphs in one
// tool disagreeing: the thread walker followed `import report_utils` (a module a
// `sys.path` edit puts in reach) while the layer census read the same import
// as a third-party package and proposed "the files in jobs/ do not import
// one another", which was false. The linker (scripts/cross_file_link.py, with
// scripts/syspath_roots.py) is where an import is resolved: it stamps the
// answer the spelling alone does not give on the import node
// (`resolvedModules` {spelled: module}: a script's sibling, a module under a
// sys.path root) and, where a file puts a folder OUTSIDE the project on
// sys.path, `outOfTree` {spelled: folder}. Every reader of Python imports
// asks these functions, so they all give the linker's answer.
//
// Mirrors cross_file_link.parse_import_from_node for a relative import: the
// package is the importing module without its last part, a dot per level.

export interface PyImportNode {
  type?: string;
  module?: string;
  names?: string[];
  resolvedModules?: Record<string, string>;
  outOfTree?: Record<string, string>;
}

/** What one name of an import binds: `import a.b as c` → {spelled "a.b",
 *  binding "c"}; `import a.b` binds "a"; `from m import x as y` → {spelled
 *  "m", name "x", binding "y"}. */
export interface PyImportName { spelled: string; name?: string; binding: string }

const splitAs = (x: string): [string, string | undefined] => {
  const [a, b] = String(x).split(" as ");
  return [a.trim(), b?.trim()];
};

/** Every name an import node binds, the `" as "` convention split once. */
export function pyImportNames(n: PyImportNode): PyImportName[] {
  if (n.type === "import") {
    return (n.names ?? []).map((x) => {
      const [spelled, alias] = splitAs(x);
      return { spelled, binding: alias ?? spelled.split(".")[0] };
    });
  }
  const spelled = String(n.module ?? "");
  return (n.names ?? []).map((x) => {
    const [name, alias] = splitAs(x);
    return { spelled, name, binding: alias ?? name };
  });
}

/** The modules an import node spells, each once (`import a, b as c` → a, b). */
export function pyImportSpecs(n: PyImportNode): string[] {
  if (n.type === "import") return [...new Set(pyImportNames(n).map((x) => x.spelled))];
  return n.module === undefined ? [] : [String(n.module)];
}

/** A relative spelling against the importing module, as the linker reads it. */
function relative(spelled: string, fileModule: string): string | null {
  let dots = 0;
  while (spelled[dots] === ".") dots++;
  if (!dots) return null;
  let pkg = fileModule.split(".").slice(0, -1);
  if (dots - 1 > pkg.length) return null;
  if (dots > 1) pkg = pkg.slice(0, pkg.length - (dots - 1));
  return [...pkg, spelled.slice(dots)].filter(Boolean).join(".");
}

/** The module a spelling means: the linker's stamp, a relative import read
 *  against the importing module, else the spelling itself. */
export function pyResolvedModule(n: PyImportNode, spelled: string, fileModule = ""): string {
  const stamped = n.resolvedModules?.[spelled];
  if (stamped) return stamped;
  return relative(spelled, fileModule) ?? spelled;
}

/** The folder outside the project a spelling may live under (a file's own
 *  sys.path edit put it there), or undefined. Only a possibility: a reader
 *  that knows the module as a package (a table) says so instead. */
export function pyOutOfTree(n: PyImportNode, spelled: string): string | undefined {
  return n.outOfTree?.[spelled];
}

/** Did the linker (or a relative spelling) say this is a project module? */
export function pyResolvedByLinker(n: PyImportNode, spelled: string): boolean {
  return !!n.resolvedModules?.[spelled] || spelled.startsWith(".");
}

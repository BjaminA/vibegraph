// 2026-10-30: a constant another project file defines, read where it is
// used. `from pkg.dates import DATE_RE` then `DATE_RE.search(s)`: the
// receiver is project code with nothing for the linker to follow into (a
// module-level value, not a function), so every such call read "project
// code, unlinked" (on a field review, the largest group of them). The
// defining file says what the value is (`DATE_RE = re.compile(...)`) and
// its own imports say what `re` is; stack_attribution reads the binding as a
// local of THAT file, as weak as any local binding, never an effect.
//
// Two spellings: the value imported by name (bound as `DATE_RE`, through
// any shim that re-imports it), and read through an imported module
// (`cfg.LIMITS.values()`, bound as `cfg.LIMITS`, only for the names the
// file uses). Python only: which file an import names is the stack index's
// answer (`targetOf`, stack.ts collect), never a second resolution here.
import { localBindings, type LocalBinding } from "../shared/stack_attribution.ts";
import { languageForPath } from "../shared/languages.ts";

interface IrLike { language?: unknown; modulePath?: unknown; nodes?: ReadonlyArray<any> }

/** a re-export chain is followed this far (the linker's own limit) */
const MAX_HOPS = 5;

/** `X` / `X as Y` → [X, Y]. */
function entryNames(entry: string): [string, string] {
  const [name, alias] = entry.split(" as ").map((s) => s.trim());
  return [name, alias || name];
}

const atModuleLevel = (id: unknown): boolean => typeof id === "string" && !/\.(fn|class)\//.test(id);

interface Imported { from: string; name: string; bound: string }

/** Per importing file, the bindings of the module-level values it imports
 *  from other project files, each with the file that defines it. */
export function importedConstants(
  files: Readonly<Record<string, IrLike>>,
  targetOf: (file: string, spec: string) => string | undefined,
): Record<string, LocalBinding[]> {
  const isPython = (f: string): boolean => (files[f]?.language ?? languageForPath(f)?.id) === "python";
  const fileOf = new Map<string, string>();
  for (const [f, ir] of Object.entries(files)) if (isPython(f) && typeof ir.modulePath === "string" && ir.modulePath) fileOf.set(ir.modulePath, f);

  const importsCache = new Map<string, Imported[]>();
  const imports = (f: string, moduleLevelOnly: boolean): Imported[] => {
    const key = `${moduleLevelOnly ? 1 : 0}${f}`;
    const hit = importsCache.get(key);
    if (hit) return hit;
    const out: Imported[] = [];
    for (const n of files[f]?.nodes ?? []) {
      if (n?.type !== "import_from" || typeof n.module !== "string" || !n.module) continue;
      if (moduleLevelOnly && !atModuleLevel(n.id)) continue;
      const from = targetOf(f, n.module);
      if (!from || from === f) continue;
      for (const e of Array.isArray(n.names) ? n.names : []) {
        if (typeof e !== "string" || e.trim() === "*") continue;
        const [name, bound] = entryNames(e);
        out.push({ from, name, bound });
      }
    }
    importsCache.set(key, out);
    return out;
  };
  // the modules a file binds a name to: `import pkg.bg as bg`, `from pkg import bg`
  const moduleBindings = (f: string): Map<string, string> => {
    const out = new Map<string, string>();
    for (const n of files[f]?.nodes ?? []) {
      const names = Array.isArray(n?.names) ? n.names.filter((x: unknown): x is string => typeof x === "string") : [];
      if (n?.type === "import") {
        for (const e of names) {
          if (!e.includes(" as ")) continue;
          const [spec, bound] = entryNames(e);
          const file = targetOf(f, spec);
          if (file && file !== f) out.set(bound, file);
        }
      } else if (n?.type === "import_from" && typeof n.module === "string" && n.module) {
        const pkg = targetOf(f, n.module);
        const base = pkg ? files[pkg]?.modulePath : undefined;
        if (typeof base !== "string" || !base) continue;
        for (const e of names) {
          const [name, bound] = entryNames(e);
          const file = fileOf.get(`${base}.${name}`);
          if (file && file !== f) out.set(bound, file);
        }
      }
    }
    return out;
  };
  const valuesCache = new Map<string, Map<string, LocalBinding[]>>();
  const values = (f: string): Map<string, LocalBinding[]> => {
    let m = valuesCache.get(f);
    if (!m) {
      m = new Map();
      const nodes = (files[f]?.nodes ?? []).filter((n) => n?.type === "assignment" && atModuleLevel(n.id));
      for (const b of localBindings(nodes, "python")) m.set(b.name, [...(m.get(b.name) ?? []), b]);
      valuesCache.set(f, m);
    }
    return m;
  };
  // the value, or the module-level re-import it came through (a shim)
  const defined = (f: string, name: string, hops: number): { file: string; binds: LocalBinding[] } | null => {
    const own = values(f).get(name);
    if (own) return { file: f, binds: own };
    if (hops >= MAX_HOPS) return null;
    const via = imports(f, true).find((i) => i.bound === name);
    return via ? defined(via.from, via.name, hops + 1) : null;
  };

  const out: Record<string, LocalBinding[]> = {};
  const add = (f: string, bound: string, d: { file: string; binds: LocalBinding[] } | null): void => {
    if (d) for (const b of d.binds) (out[f] ??= []).push({ ...b, name: bound, definedIn: d.file });
  };
  for (const f of Object.keys(files)) {
    if (!isPython(f)) continue;
    for (const i of imports(f, false)) add(f, i.bound, defined(i.from, i.name, 1));
    const mods = moduleBindings(f);
    if (!mods.size) continue;
    const used = new Set<string>();
    for (const n of files[f]?.nodes ?? []) {
      for (const t of [n?.funcName, n?.callTarget]) {
        const m = typeof t === "string" ? /^([A-Za-z_]\w*)\.([A-Za-z_]\w*)\./.exec(t) : null;
        if (m && mods.has(m[1])) used.add(`${m[1]}.${m[2]}`);
      }
    }
    for (const u of used) {
      const [alias, name] = u.split(".");
      add(f, u, defined(mods.get(alias)!, name, 1));
    }
  }
  return out;
}

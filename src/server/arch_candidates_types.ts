// CANDIDATE COMPONENTS (RoadmapV2 1B): the shapes and the parameters. A
// candidate is a guess at one responsibility, read from the code alone. It is
// not a deployment box (arch_model.ts), nobody has approved it, and nothing
// that ships reads it except `architecture --candidates`.

export interface CandidateParameters {
  /** the share that counts as "most of": strictly more than this */
  majority: number;
  /** from this many separate parts on, a helper is a service and a start is wiring */
  separateParts: number;
  /** placed files a folder needs before it says anything about an unread one */
  neighbours: number;
  /** units one workflow walk may visit before it stops and says so */
  walkUnits: number;
  /** boundaries listed that nothing crosses, whose two sides only meet in
   *  something shared or a start; the pairs left out are counted */
  listedBoundaries: number;
}

/** Every constant the method has, with its reason. */
export const CANDIDATE_PARAMETERS: CandidateParameters = { majority: 0.5, separateParts: 3, neighbours: 2, walkUnits: 500, listedBoundaries: 5000 };
export const PARAMETER_REASONS: Record<keyof CandidateParameters, string> = {
  majority: "a share, so it does not depend on project size: one half is the only point at which at most one part can hold most of anything",
  separateParts: "one user is a private helper and two are a relation between two parts; three is the first count at which something serves parts that have no other tie",
  neighbours: "one neighbour cannot agree with anything; two is the fewest that can",
  walkUnits: "a bound on work, not on the answer: a walk that reaches it is reported as stopped",
  listedBoundaries: "a bound on output, not on the answer: pairs grow with the square of the components. A pair with evidence that crosses it is always listed. The limit applies to the pairs that meet only in something shared or a start, and those beyond it are counted, each pair once",
};

export type UnitKind = "entry-point" | "function" | "class" | "remainder";
export type EvidenceType = "call" | "import" | "shared-write" | "read" | "launch" | "crossing" | "co-change";

/** A top-level function or class, a nested function that is an entry point, or
 *  what is left of a file (its module-level code). */
export interface Unit {
  id: string;
  file: string;
  name: string;
  kind: UnitKind;
  line: number;
  /** the entry point discovery found here, when something outside starts it */
  entry?: string;
  /** a test or generated code: placed after the parts exist, never forming one */
  follower?: "test" | "generated";
}

/** One directed fact, with where it is written. `to` is a unit, or a store
 *  (`table:orders`, `files:cache/*`). */
export interface EvidenceEdge {
  type: EvidenceType;
  from: string;
  to: string;
  file: string;
  line: number;
  /** why it is reported and not used to join: absent when it may join */
  notJoining?: string;
}

export interface EvidenceGraph {
  units: Map<string, Unit>;
  edges: EvidenceEdge[];
  /** each store's writers, and the files whose SQL defines it */
  stores: Map<string, { writers: Set<string>; readers: Set<string>; definedBy: Set<string> }>;
  /** files that only wrap an outside tool (the stack index's funnels) */
  wrappers: Set<string>;
  /** a file's entry-point unit ids */
  entriesOf: Map<string, string[]>;
  /** every entry point, tests and library functions included → the unit that holds it */
  unitOfEntry: Map<string, string>;
  coChange: ReadonlyArray<{ a: string; b: string; commits: number }>;
}

/** The smallest thing the partition moves: units of one file that stand or
 *  fall together, or several such parts that depend on each other in a cycle. */
export interface Block {
  id: number;
  units: string[];
  files: string[];
}

export interface BlockGraph {
  blocks: Block[];
  blockOf: Map<string, number>;
  /** block → the blocks it uses, by evidence that may join */
  uses: Map<number, Set<number>>;
  usedBy: Map<number, Set<number>>;
  /** blocks nothing may form a part around: tests and generated code */
  followers: Set<number>;
  /** store → the blocks that write it */
  writers: Map<string, Set<number>>;
  /** blocks that touch a store, directly or through what they use */
  carriesData: Set<number>;
  /** blocks that only wrap an outside tool and touch no store of their own */
  wrapperBlocks: Set<number>;
  /** blocks most of the project uses, that carry no data */
  ubiquitous: Set<number>;
  /** block → the files with entry points of their own that it hooks up */
  mounts: Map<number, Set<string>>;
  cycles: Cycle[];
}

export interface Cycle {
  members: string[];
  edges: EvidenceEdge[];
  /** false when it holds most of the project and so says nothing about parts */
  keptWhole: boolean;
}

/** What a partitioning step returns: groups of blocks, the reasons it recorded
 *  (not every join has one: arch_candidates_reasons.ts), and the blocks it
 *  found to serve several groups. */
export interface Partition {
  group: Map<number, number>;
  /** a block that belongs to further groups as well as its own */
  also: Map<number, Set<number>>;
  shared: Map<number, string>;
  wiring: Map<number, string>;
  reasons: Map<number, string>;
  /** stores several groups write, with why none owns them */
  sharedStores: Map<string, string>;
  /** the store each group keeps */
  keeps: Map<string, number>;
}
export type PartitionStep = (graph: BlockGraph, evidence: EvidenceGraph, parameters: CandidateParameters) => Partition;

export interface Evidence { type: EvidenceType; from: string; to: string; at: string; notJoining?: string }

export interface ComponentModule { file: string; symbols: string[]; basis: "evidence" | "location" }
export interface CandidateComponent {
  id: string;
  /** names what is in it and claims nothing */
  label: string;
  entryPoints: string[];
  modules: ComponentModule[];
  stores: string[];
  /** units that belong to another candidate too */
  overlapping: string[];
  reasons: string[];
  evidence: Evidence[];
  tests: string[];
  generated: string[];
  /** the packages its modules are in: information, never a reason to join or split */
  packages: string[];
}
export interface SharedService { id: string; kind: "code" | "store"; files: string[]; symbols: string[]; usedBy: string[]; reason: string; evidence: Evidence[] }
export interface Wiring { symbols: string[]; files: string[]; starts: string[]; reason: string; evidence: Evidence[] }
/** One line of code that ties one side of a boundary to a meeting point. */
export interface SideLine extends Evidence {
  /** how many lines tie this side to it: this is one, the record has the rest */
  of: number;
  /** the line hooks up a file and names nothing of this side: the entry points
   *  of this side that the file holds */
  mounts?: string[];
}
/** A shared service, shared store or start that both sides meet in: a reference
 *  to its record, and one line for each side. Repeating the record on every
 *  boundary would more than double the output. */
export interface MeetingPoint {
  kind: SharedService["kind"] | "start";
  /** the `id` of a record in `shared`; for a start, the first symbol of a record in `wiring` */
  ref: string;
  a: SideLine;
  b: SideLine;
}
export interface Boundary {
  a: string;
  b: string;
  /** a summary: `crossing` and `shared` are complete */
  reason: string;
  /** joining evidence kept inside each side, and what crosses between them */
  inside: { a: number; b: number };
  crossing: Evidence[];
  shared: MeetingPoint[];
}
export interface Overlap { entryPoint: string; home: string[]; reaches: string[]; evidence: Evidence[]; stopped?: true }

/** A folder with a package manifest ("." is the project's own), and the files
 *  whose nearest manifest it holds. */
export interface PackageFiles { id: string; files: string[] }

/** What is reported about units and files besides where they are placed. */
export interface CandidateReport {
  /** every function and class in no component, shared service or start */
  unassignedSymbols: Array<{ id: string; reason: string }>;
  /** tests and generated code, accounted for by file; left out when there are none */
  followers?: { files: number; symbols: number; rule: string };
  /** files the parser marked as read only in part, with what it dropped */
  partlyRead: Array<{ id: string; reason: string }>;
  /** a file under no manifest is in none of them */
  packages: PackageFiles[];
}

export interface ArchCandidates extends CandidateReport {
  format: "vibegraph.arch-candidates";
  version: 1;
  status: "derived";
  notice: string;
  system: { files: number; entryPoints: number; symbols: number; components: number };
  /** groups of components that calls or imports link; left out when there are
   *  none, or when one group would hold them all */
  subsystems?: Array<{ id: string; components: string[]; reason: string }>;
  components: CandidateComponent[];
  shared: SharedService[];
  wiring: Wiring[];
  overlaps: Overlap[];
  boundaries: Boundary[];
  /** pairs beyond the limit that nothing crosses, each counted once */
  boundariesNotListed?: number;
  cycles: Array<{ members: string[]; keptWhole: boolean; evidence: Evidence[] }>;
  unassigned: Array<{ id: string; reason: string }>;
  notCovered: Array<{ id: string; reason: string }>;
  edges: Evidence[];
  /** every entry point and file → the components that hold it */
  placements: { entryPoints: Record<string, string[]>; files: Record<string, string[]> };
  parameters: CandidateParameters;
  limits: string[];
}

export const CANDIDATE_LIMITS = [
  "derived from the code as it is written. Nobody has approved it, and it changes no group, map or export",
  "two parts that each write a store of their own, and share only a helper, can stay apart, so one responsibility can show as two",
  "between files, a read of a store is listed and is not used to join, so code that only reads can be apart from the code that writes",
  "a class is one unit, apart from a method that is an entry point, so two responsibilities among its other methods are not told apart",
  "a call the parser could not link (a computed name, a method on an unknown receiver) is not in the evidence as a call, so a missing line is not proof that two units are unrelated",
  "a start, an HTTP call or a tool call whose target was found is listed as a launch or a crossing, tests and generated code aside, and by itself it does not join or split a component",
];

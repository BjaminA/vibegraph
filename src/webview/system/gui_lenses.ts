// The map's GUI-only lenses in one place (2026-10-30, when the Data lens made
// a fifth): which names are lenses, which legend each borrows, and the model
// a lens draws through the Tools pipeline. The lenses the exported artifacts
// share stay ARCH_LENSES (archLayout.ts); these are the page's own.

import { ARCH_LENSES, type ArchLens } from "./archLayout";
import type { MapLens } from "./ArchPanel";
import type { ArchModelRecord, InsightRecord } from "../../shared/protocol";
import type { DataLens } from "../../server/data_lens";
import { configModel } from "./arch_config";
import { dataModel } from "./arch_data";
export { useDataLens } from "./dataLensStore";

export const GUI_LENSES = ["config", "journeys", "resources", "decisions", "data"] as const;

export const isMapLens = (l: string | null): l is MapLens => !!l && ((ARCH_LENSES as readonly string[]).includes(l) || (GUI_LENSES as readonly string[]).includes(l));

/** The legend a lens borrows: the pipeline it is drawn through. */
export function legendLens(lens: MapLens): ArchLens {
  if (lens === "config" || lens === "data") return "tools";
  if (lens === "journeys") return "flows";
  if (lens === "resources" || lens === "decisions") return "payloads";
  return lens;
}

/** The flows list belongs to the lenses that draw the project's processes and hops. */
export const showsFlows = (lens: MapLens) => lens !== "config" && lens !== "journeys" && lens !== "data";

/** The model a lens draws through the Tools pipeline, or null when it is not one of those. */
export function toolsLensModel(lens: MapLens, arch: ArchModelRecord, insight: InsightRecord | null | undefined, data: DataLens | null): ArchModelRecord | null {
  if (lens === "config") return configModel(arch, insight?.env);
  if (lens === "data") return dataModel(arch, data);
  return null;
}

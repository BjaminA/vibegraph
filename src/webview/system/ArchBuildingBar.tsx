// The map's word on what is being built (2026-10-27, arch_building.ts): who is
// building, how many boxes and edges on this map it marks, and what it wrote
// that this map has no box for. Mounted only while something builds, like
// every working card (the M-GF3.2 exception), and gone when it ends, which is
// when the marks on the map stop.

import React from "react";
import { WorkingCard } from "../tasks/WorkingCard";
import type { BuildingBar } from "./useArchBuilding";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function ArchBuildingBar({ bar }: { bar: BuildingBar }) {
  const marked = [bar.boxes ? count(bar.boxes, "box", "boxes") : "", bar.edges ? count(bar.edges, "edge", "edges") : ""].filter(Boolean).join(" and ");
  const steps = [
    ...bar.by.map((by) => ({ at: "", text: `building: ${by}` })),
    ...(bar.offMap.length ? [{ at: "", text: `wrote ${bar.offMap.slice(0, 3).join(", ")}${bar.offMap.length > 3 ? `, +${bar.offMap.length - 3}` : ""}: no box on this map holds ${bar.offMap.length === 1 ? "it" : "them"}` }] : []),
  ];
  return (
    <WorkingCard
      data-arch-building-bar={String(bar.boxes + bar.edges)}
      title={marked ? `Building ${marked} on this map` : "Building: nothing on this map yet"}
      steps={steps}
      note="Marked boxes and edges are what it builds; the marks stop when it ends. A box the code adds flashes once."
      // bottom right, above the chat button: the map it describes stays in view
      style={{ position: "absolute", bottom: 72, right: 16, zIndex: 30, width: 320, pointerEvents: "none" }}
    />
  );
}

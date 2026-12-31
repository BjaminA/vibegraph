export type Status = "uploaded" | "converting" | "ready" | "failed" | "published";

const AFTER: Record<Status, Status[]> = {
  uploaded: ["converting"],
  converting: ["ready", "failed"],
  failed: ["converting"],
  ready: ["published"],
  published: [],
};

/** True when an episode may go from one status to the other. */
export function canMove(from: Status, to: Status): boolean {
  return AFTER[from].includes(to);
}

/** True once there is something for listeners to download. */
export function isReady(status: Status): boolean {
  return canMove(status, "published");
}

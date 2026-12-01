import fs from "node:fs";

export function orgTown(slug: string): string {
  const rec = JSON.parse(fs.readFileSync(`data/orgs/${slug}.json`, "utf8"));
  const { name } = rec;
  return `${name} in ${rec.town}`;
}

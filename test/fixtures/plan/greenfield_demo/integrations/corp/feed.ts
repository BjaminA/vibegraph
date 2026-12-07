import { OrbitClient } from "@acme/orbit-client";

export async function corpFeed(token: string): Promise<string[]> {
  const orbit = new OrbitClient(token);
  return orbit.listNames();
}

"use client";
import { signingKey } from "../lib/secrets";

export function Leaky() {
  return <span>{signingKey().slice(0, 4)}</span>;
}

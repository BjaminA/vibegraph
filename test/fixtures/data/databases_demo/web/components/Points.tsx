"use client";
import { award } from "../lib/points";

export default function Points() {
  return <button onClick={() => award("a", 1)}>award</button>;
}

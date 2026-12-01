"use client";
import { record, saveNote } from "../lib/ledger";
import { channel } from "../lib/rpcClient";

export default function Wallet() {
  return (
    <div>
      <button onClick={() => record("a", 1)}>pay</button>
      <button onClick={() => saveNote("hello")}>note</button>
      <button onClick={() => channel()}>ping</button>
    </div>
  );
}

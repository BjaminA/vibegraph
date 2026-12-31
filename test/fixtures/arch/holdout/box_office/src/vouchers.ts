import { pounds } from "./money";

export interface Voucher {
  code: string;
  pence: number;
  expires: string;
}

/** Takes a gift voucher off a total. What is left on the voucher stays on it. */
export function spend(voucher: Voucher, total: number, today: string) {
  if (voucher.expires < today) return { total, left: voucher.pence, note: "expired" };
  const used = Math.min(voucher.pence, total);
  return { total: total - used, left: voucher.pence - used, note: `${pounds(used)} off` };
}

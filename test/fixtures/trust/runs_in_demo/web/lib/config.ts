"use client";
// A browser setting read at build time; this one should never have been public.
export const paymentSecret = process.env.NEXT_PUBLIC_PAYMENT_SECRET ?? "";

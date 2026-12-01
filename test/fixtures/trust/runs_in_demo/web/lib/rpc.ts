import * as grpc from "@grpc/grpc-js";

const client = new grpc.Client(process.env.NEXT_PUBLIC_PRICES_URL ?? "localhost:50051", grpc.credentials.createInsecure());

/** Ask the price service for one order's price. */
export function fetchPrice(id: string) {
  const token = process.env.PRICES_TOKEN ?? "";
  return client.makeUnaryRequest("/prices.Prices/Get", (x: string) => Buffer.from(x), (b: Buffer) => b.toString(), `${id}:${token}`, () => {});
}

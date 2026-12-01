// Nothing in this tree calls it yet; its package says it runs under Node.
import * as grpc from "@grpc/grpc-js";

export function connect(url: string) {
  return new grpc.Client(url, grpc.credentials.createInsecure());
}

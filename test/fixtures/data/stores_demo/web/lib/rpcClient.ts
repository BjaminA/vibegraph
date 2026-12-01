// Browser code reaching for a server-side client.
import { connect } from "@acme/grpc";

export function channel() {
  return connect("platform:443");
}

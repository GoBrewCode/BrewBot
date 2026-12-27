import { INPUT_LIMITS } from "../input-limits";
import { adminRoute, fields, identifier, nullable, type OptionalRouteCodec, oneOf, string } from "./admin-wire";

export const DIRECT_JOIN_ROUTE = "/v1/join/direct";

export const DIRECT_JOIN_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [
    DIRECT_JOIN_ROUTE,
    adminRoute(
      fields({
        inviteToken: identifier,
        username: string(64),
        password: string(256),
        name: nullable(string(INPUT_LIMITS.accountName)),
      }),
      fields({ sessionToken: string(512), member: fields({ role: oneOf("owner", "admin", "member") }) }),
    ),
  ],
]);

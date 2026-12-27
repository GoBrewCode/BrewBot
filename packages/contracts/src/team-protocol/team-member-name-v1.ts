import { INPUT_LIMITS } from "../input-limits";
import {
  adminRoute,
  boolean,
  fields,
  identifier,
  nullable,
  type OptionalRouteCodec,
  oneOf,
  string,
} from "./admin-wire";

export const TEAM_MEMBER_NAME_CAPABILITY = "team-member-name-v1";
export const TEAM_MEMBER_NAME_ROUTE = "/v1/team/member-name";

export const TEAM_MEMBER_NAME_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [
    TEAM_MEMBER_NAME_ROUTE,
    adminRoute(
      fields({ memberId: identifier, name: string(INPUT_LIMITS.accountName) }),
      fields({
        id: identifier,
        username: string(INPUT_LIMITS.email),
        email: nullable(string(INPUT_LIMITS.email)),
        name: nullable(string(INPUT_LIMITS.accountName)),
        avatarUrl: nullable(string(INPUT_LIMITS.avatarUrl)),
        role: oneOf("owner", "admin", "member"),
        createdAt: string(64),
        disabled: boolean,
      }),
    ),
  ],
]);

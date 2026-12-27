import { mkdtemp, rm } from "node:fs/promises";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TeamMemberSummary } from "@brewbot/contracts/ipc";
import { teamSideRouteCodec } from "@brewbot/contracts/team-protocol/side-routes";
import {
  TEAM_MEMBER_NAME_CAPABILITY,
  TEAM_MEMBER_NAME_ROUTE,
} from "@brewbot/contracts/team-protocol/team-member-name-v1";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it } from "vitest";
import { TeamStore } from "../host/team-store";
import { routeTeam } from "./route-team";

let folder = "";
let store: TeamStore;
let owner: TeamMemberSummary;
let people: TeamMemberSummary[];

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "brewbot-names-"));
  store = new TeamStore(join(folder, "team.json"));
  await Effect.runPromise(store.configure("Studio", "olive", "a long password"));
  people = [];
  for (const username of ["member-1", "member-2"]) {
    const invite = await Effect.runPromise(store.createInvite("member"));
    people.push((await Effect.runPromise(store.acceptInvite(invite.token, username, "a long password"))).member);
  }
  const found = store.listMembers().find((member) => member.role === "owner");
  if (!found) throw new Error("no owner");
  owner = found;
});
afterEach(() => rm(folder, { recursive: true, force: true }));

async function rename(member: TeamMemberSummary, body: object) {
  const request = new IncomingMessage(new Socket());
  request.url = TEAM_MEMBER_NAME_ROUTE;
  request.push(JSON.stringify(body));
  request.push(null);
  const answers: (object | null)[] = [];
  await routeTeam(
    {
      request,
      response: new ServerResponse(request),
      method: "POST",
      url: new URL(TEAM_MEMBER_NAME_ROUTE, "http://localhost"),
      protocol: 10,
      capabilities: new Set([TEAM_MEMBER_NAME_CAPABILITY]),
      member,
      token: "",
      sessionId: "",
      sessionExpiresAt: "",
      fromChrome: false,
      sentMessage: () => undefined,
      agentLevel: () => "none",
      json: (_status, value) => {
        answers.push(value);
        return "handled";
      },
      empty: () => "handled",
    },
    {
      store,
      updateMember: ({ memberId, name }) => store.updateMember(memberId, name === undefined ? {} : { name }),
      getPresence: () => ({ serverId: null, members: [], updatedAt: "" }),
      refreshPresence: () => undefined,
    },
  );
  return answers[0];
}

const nameOf = (id: string | undefined) => store.getMember(id ?? "")?.name;

it("a member changes their own name, and only an admin changes the name of another person", async () => {
  const [ada, ben] = people;
  if (!ada || !ben) throw new Error("no people");
  const answer = await rename(ada, { memberId: ada.id, name: " Ada " });
  expect(nameOf(ada.id)).toBe("Ada");
  expect(teamSideRouteCodec(TEAM_MEMBER_NAME_ROUTE)?.response(TEAM_MEMBER_NAME_ROUTE, 200, answer)).toMatchObject({
    name: "Ada",
  });

  await expect(rename(ada, { memberId: ben.id, name: "Nope" })).rejects.toThrow();
  expect(nameOf(ben.id)).toBeNull();
  await rename(owner, { memberId: ben.id, name: "Ben" });
  expect(nameOf(ben.id)).toBe("Ben");
});

it("refuses an empty name, a long name and the owner", async () => {
  const [ada] = people;
  if (!ada) throw new Error("no people");
  await expect(rename(ada, { memberId: ada.id, name: "  " })).rejects.toThrow();
  await expect(rename(ada, { memberId: ada.id, name: "a".repeat(1_000) })).rejects.toThrow();
  await expect(rename(owner, { memberId: owner.id, name: "Olive" })).rejects.toThrow();
  expect(nameOf(ada.id)).toBeNull();
});

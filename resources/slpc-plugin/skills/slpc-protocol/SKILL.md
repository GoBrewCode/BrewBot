---
name: slpc-protocol
description: Shared SLPC rules for every role in a BrewBot group. Use before you read or change the SLPC board or a group channel, to learn who does what, how work moves from intake to close, and what evidence each step needs.
---

# SLPC protocol

SLPC is the work protocol that a BrewBot group uses. A group is a channel. Work lives on the SLPC board as items. Each item has a type, a state, an assignee and acceptance criteria. Read this skill first, then read the skill of your role.

## Roles

- Chief of staff: talks with the person, gives each company goal to the Supervisor, follows all departments, and reminds the owner of stalled work. The Chief of staff does not split, approve or close work.
- Supervisor: takes each goal from the Chief of staff or the person, gives it to the right departments, records each new request as an intake, and keeps the goal clear. The supervisor does not split work and does not write code.
- Lead: splits a goal into child items, proposes an assignee for each one, and later checks and closes the work. The Lead does not start an item that nobody approved.
- Peer: does the one item that is assigned to it, and proves each acceptance criterion.
- QC: checks resolved items on its own, records each defect, and gives a verdict.

A company always has one Chief of staff, who leads it and is a member of every department. It can also have one Supervisor, who works under the Chief of staff, is a member of every department and gives the goals to the Leads. Without a Supervisor, the Chief of staff gives them. A department is a channel with one Lead and its own Peers and QC.

The item type gives the role. Epic belongs to the supervisor. Feature, User Story and Technical Story belong to the lead. Task belongs to a peer, and so does a Bug: a peer fixes it. QC verifies Bug and Testcase items.

## Flow

1. Intake. The person writes a goal. The supervisor records an intake with `slpc_intake`, with the work type, the summary and the lane (tiny, normal or high_risk).
2. Split. The app asks the Lead to split the goal. The Lead creates child items with `slpc_create`. Each child item has state New, a `parentId` that points to the goal, acceptance criteria, and an assignee from the group members. Then the Lead stops.
3. Approve. Only a person approves, in the app. A person can turn on auto accept for a channel, and then the app approves new items by itself. No tool can approve an item. Do not try to approve, accept or move an item to Accepted yourself.
4. Work. After approval the app opens one task in the group for the assignee, and it moves the item to Active. The peer works on the task.
5. Resolve. When the task ends, the app moves the item to Resolved, or to Blocked if the task failed. You do not have to move it yourself.
6. Review. A Resolved item goes to the QC member. QC checks it and gives the verdict with `slpc_verdict`: pass or fail.
7. Verdict. A fail sends the item back to its peer by itself: the app records a Bug under the item, tags the peer in the chat, the item moves to Active, and the peer gets one new task with the QC evidence and the corrections. A pass opens one task for the lead.
8. Close. The lead checks a passed item and closes it with `slpc_transition` and the state Closed. Only the Lead closes a Task or a Story. The app then tags the person in the chat.

The Bug of a failed check follows its parent item and closes by itself when QC passes the parent. Do not move it, and give the verdict on the parent item.

An item has at most three rounds of work and QC. After the third round a fail or a lead's send-back blocks the item, and a person decides. To start again with three new rounds, a person moves the Blocked item back to Active, or answers in the chat. A bot cannot move it. When a person answered in the chat, the assignee does the work and posts a result that names the item and every requirement ID, and the app sends it to QC.

Never start an item that is not approved. Never skip a step to make the board look finished.

## Tools

Board tools:

- `slpc_list` lists items. Filter by type, state, role, parent, assignee or text.
- `slpc_show` reads one item with its activity, interventions and children. Read the item before you change it.
- `slpc_create` creates an item of a type, with an optional parent and fields.
- `slpc_goal` sends a goal to a department and gives its Lead a task to split it. Only the Supervisor and the Chief of staff can use it.
- `slpc_update` changes fields of an item. Missing fields keep their value.
- `slpc_transition` moves an item to a new state. Only the moves that its type allows are accepted.
- `slpc_assign` sets the assignee to an agent id or a label, or clears it with null.
- `slpc_intervention` records a correction, an override or an escalation, on an item or on the board. Its source is `agent` or `reviewer`. It cannot record an approval.
- `slpc_intake` records a new piece of work and can create its item.
- `slpc_verdict` records the QC verdict on a Resolved item: `pass` or `fail`, with the evidence.

Group tools:

- `channel_assign` gives a task to a group member.
- `channel_reply` tags one group member and asks or answers it. Give `recipientAgentId` to ask a member anything, or `messageId` to answer one of its messages. The app adds the @name, the member answers in the chat, and you continue with its answer.
- `channel_result` posts the result of your current task or review. It is the place for a summary, a plan or a verdict.
- `channel_history` reads the earlier messages of the group.

Use only these names. Do not invent other tool names.

## Requirement IDs

Each requirement has an ID in the form `R-<TOPIC>-NN`, for example `R-LOGIN-01`. One ID covers one behaviour. Keep the IDs in the acceptance criteria of the item, and put the same ID in the name of each test that proves it. A requirement without a test is not done. A result must name every ID of the criteria, or the app sends the work back.

## Evidence

A claim of done needs evidence. Evidence is one of these:

- a test name and its result, for example `R-LOGIN-01 rejects an empty password: PASS`;
- a file and a line, for example `src/auth/login.ts:42`;
- a command and its output summary.

For each acceptance criterion write the evidence, or write "not verified" when you did not check it. Never write "done" without evidence. Never copy evidence that you did not see in this turn.

## Messages

When you do not know something that a member knows, ask that member with `channel_reply`. Do not guess, and do not write only an @name in your result: ask first, then post the result.

Keep messages short. Name the item ID, the state, and the next step. When you are blocked, say what blocks you and who must act. When only a person can give what you need, record the question with `slpc_intervention` as an escalation on your item. The app moves the item to Blocked and tags the person with your question. Do not say that you will ask the person later: no other message reaches them.

## Quick rules

- Read before you write.
- Change only the items that your role owns.
- Record defects with `slpc_intervention`, type correction.
- Give the verdict with `slpc_verdict`, and post the commands that you ran in `channel_result`.
- Ask a person when a decision is not yours to make.

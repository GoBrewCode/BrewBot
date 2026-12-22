import { defineMessages } from "../../message";

export const messages = defineMessages("slpcBoard", {
  "slpcBoard.page.title": "Work board",
  "slpcBoard.page.previous": "Previous page",
  "slpcBoard.page.next": "Next page",
  "slpcBoard.page.status": "Page {page} of {pages}",
  "slpcBoard.search": "Search work items",
  "slpcBoard.loading": "Loading the board…",
  "slpcBoard.retry": "Retry",

  "slpcBoard.rooms.title": "Rooms",
  "slpcBoard.rooms.all": "All items",
  "slpcBoard.rooms.empty": "No rooms yet",
  "slpcBoard.room.progress": "{closed} of {total} closed",

  "slpcBoard.filter.state": "State",
  "slpcBoard.filter.type": "Type",
  "slpcBoard.filter.role": "Role",
  "slpcBoard.filter.owner": "Owner",
  "slpcBoard.filter.any": "All",
  "slpcBoard.filter.anyOwner": "Anyone",

  "slpcBoard.list.label": "Work items",
  "slpcBoard.owner.none": "Unassigned",
  "slpcBoard.empty.title": "No work items match",
  "slpcBoard.empty.hint": "Change the filters or the search, or add a new request.",
  "slpcBoard.error.title": "The board could not be loaded.",

  "slpcBoard.type.epic": "Epic",
  "slpcBoard.type.feature": "Feature",
  "slpcBoard.type.userStory": "User Story",
  "slpcBoard.type.technicalStory": "Technical Story",
  "slpcBoard.type.task": "Task",
  "slpcBoard.type.bug": "Bug",
  "slpcBoard.type.testcase": "Testcase",

  "slpcBoard.state.new": "New",
  "slpcBoard.state.accepted": "Accepted",
  "slpcBoard.state.active": "Active",
  "slpcBoard.state.resolved": "Resolved",
  "slpcBoard.state.closed": "Closed",
  "slpcBoard.state.blocked": "Blocked",
  "slpcBoard.state.removed": "Removed",

  "slpcBoard.role.supervisor": "Supervisor",
  "slpcBoard.role.lead": "Lead",
  "slpcBoard.role.peer": "Peer",
  "slpcBoard.role.qc": "QC",

  "slpcBoard.priority.p0": "P0",
  "slpcBoard.priority.p1": "P1",
  "slpcBoard.priority.p2": "P2",
  "slpcBoard.priority.p3": "P3",
});

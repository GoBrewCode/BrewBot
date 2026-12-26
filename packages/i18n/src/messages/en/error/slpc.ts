import { defineMessages } from "../../../message";

export const messages = defineMessages("error.slpc", {
  "error.slpc.transition": "This item cannot move to that state now. Choose one of the allowed states.",
  "error.slpc.off": "Harness is off. An owner or admin can turn it on in Server Settings > Experimental.",
  "error.slpc.serverTooOld": "This server does not share Harness. Update BrewBot on the computer that runs it.",
  "error.slpc.missing": "This work item no longer exists.",
  "error.slpc.invalid": "Harness refused this field value.",
  "error.slpc.approval":
    "Only a person can approve a work item or record an approval. Ask a person in the group to approve it.",
  "error.slpc.notApproved":
    "A person has not approved this work item yet, so it cannot start. Ask a person to approve it first.",
  "error.slpc.locked": "This work item is locked for bots now. Ask the group's lead or a person to change it.",
  "error.slpc.assignee":
    "A person must pick an assignee who is a member of this group, and that member needs the role the item type needs. Pick one and approve again.",
  "error.slpc.changed": "This work item changed after you read it. Review it again, then approve it.",
  "error.slpc.supervisor":
    "The new Supervisor must first be a member of every SLPC channel. Add that bot to each channel, then choose it again.",
  "error.slpc.notVerified":
    "This work item has not passed QC in its current round, so a bot cannot close it. Ask the QC member to check it, or ask a person to close it.",
  "error.slpc.notResolved": "This work item is not Resolved, so QC cannot record a verdict on it now.",
  "error.slpc.openChildren":
    "This work item still has child items that are not Closed or Removed. Finish them first. The app then opens a task to finish this item.",
  "error.slpc.team":
    "This team is not complete. An SLPC team needs a Supervisor, a Lead, a Peer and a QC. Add the missing bots first.",
  "error.slpc.needsPerson": "A person must decide how this blocked work item goes on.",
  "error.slpc.verdict":
    "A different verdict is already recorded for this round of the work item. Ask a person to decide.",
  "error.slpc.role":
    "Your SLPC role in this group does not allow this action. Do the steps your role allows and ask the group's lead for the rest.",
});

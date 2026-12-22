import { defineMessages } from "../../../message";

export const messages = defineMessages("error.slpc", {
  "error.slpc.transition": "This item cannot move to that state now. Choose one of the allowed states.",
  "error.slpc.off": "The SLPC board is off. An owner or admin can turn it on in Server Settings > Experimental.",
  "error.slpc.missing": "This work item no longer exists.",
  "error.slpc.invalid": "The SLPC board refused this field value.",
  "error.slpc.approval":
    "Only a person can approve a work item or record an approval. Ask a person in the group to approve it.",
  "error.slpc.notApproved":
    "A person has not approved this work item yet, so it cannot start. Ask a person to approve it first.",
  "error.slpc.locked": "This work item is locked for bots now. Ask the group's lead or a person to change it.",
  "error.slpc.role":
    "Your SLPC role in this group does not allow this action. Do the steps your role allows and ask the group's lead for the rest.",
});

import { defineMessages } from "../../../message";

export const messages = defineMessages("error.slpc", {
  "error.slpc.transition": "This item cannot move to that state now. Choose one of the allowed states.",
  "error.slpc.off": "The SLPC board is off. An owner or admin can turn it on in Server Settings > Experimental.",
  "error.slpc.missing": "This work item no longer exists.",
  "error.slpc.invalid": "The SLPC board refused this field value.",
});

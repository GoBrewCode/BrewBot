import { defineMessages } from "../../../message";

export const messages = defineMessages("error.slpc", {
  "error.slpc.transition": "This item cannot move to that state now. Choose one of the allowed states.",
  "error.slpc.off": "Harness is off. An owner or admin can turn it on in Server Settings > Experimental.",
  "error.slpc.missing": "This work item no longer exists.",
  "error.slpc.invalid": "Harness refused this field value.",
});

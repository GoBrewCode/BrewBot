import { defineMessages } from "../../../message";

export const messages = defineMessages("error.slpcTeam", {
  "error.slpcTeam.invalid": "The SLPC team setup is not valid. Check the group name and the four seats.",
  "error.slpcTeam.seat": "A bot is missing or is used in two seats. Choose a different bot for this role.",
  "error.slpcTeam.provider": "The provider for this role is not signed in. Sign in to it, then try again.",
  "error.slpcTeam.model": "The provider does not offer the model for this role. Choose another model.",
  "error.slpcTeam.step": "Creating the SLPC team stopped. Continue to finish the remaining steps.",
  "error.slpcTeam.remote": "The SLPC team can only be created on this computer.",
  "error.slpcTeam.load": "The SLPC team setup could not load. Try again.",
});

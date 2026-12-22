import { defineMessages } from "../../../message";

export const messages = defineMessages("error.computerUse", {
  "error.computerUse.noAppToDrag": "This build of BrewBot has no application to drag.",
  "error.computerUse.helpWindowChanged": "The permission help window changed before the drag started.",
  "error.computerUse.noAppToShow": "This build of BrewBot has no application to show.",
  "error.computerUse.noDriver": "This computer has no Computer Use driver.",
  "error.computerUse.socketPathTooLong":
    "The Computer Use socket path is {length} characters, and this system allows {limit}.",
  "error.computerUse.socketDirectoryNotDirectory": "The Computer Use socket directory {path} is not a directory.",
  "error.computerUse.socketDirectoryOtherOwner": "The Computer Use socket directory {path} belongs to another user.",
  "error.computerUse.socketDirectoryShared": "The Computer Use socket directory {path} is open to other users.",
  "error.computerUse.socketNotReady": "It did not accept a connection in {seconds} seconds. {reason}",
  "error.computerUse.stoppedByUser":
    "The user stopped Computer Use for this agent. Do not use Computer Use again in this turn.",
  "error.computerUse.backgroundOnly":
    "Nothing was sent. The user keeps their mouse and keyboard on this computer, so BrewBot refuses bring_to_front, delivery_mode foreground and scope desktop. Do not retry them. Use element actions, set_value, or background clicks and keys on a window. If the app accepts none of them, tell the user in one plain sentence that this step needs their screen, and that they can turn off Keep my mouse and keyboard free in Settings > Computer Use.",
});

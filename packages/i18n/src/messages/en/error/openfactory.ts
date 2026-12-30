import { defineMessages } from "../../../message";

export const messages = defineMessages("error.openfactory", {
  "error.openfactory.folderMissing": "The folder that you picked no longer exists. Pick it again.",
  "error.openfactory.nodeMissing": "The OpenFactory check needs Node.js on this computer, and none was found.",
  "error.openfactory.timeout": "The OpenFactory check ran too long and stopped.",
  "error.openfactory.runFailed": "The OpenFactory check failed.",
  "error.openfactory.reportInvalid": "The OpenFactory check gave no readable report.",
});

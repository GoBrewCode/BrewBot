import { defineMessages } from "../../message";

export const messages = defineMessages("phoneChat", {
  "phoneChat.settings.title": "Phone chat",
  "phoneChat.settings.description": "Chat with your bots from the browser of your phone.",
  "phoneChat.settings.offTitle": "Chat from your phone",
  "phoneChat.settings.offDescription":
    "Your phone opens a chat page that this computer serves. No account is needed. The phone must be on the same Wi-Fi, or on the same Tailscale network.",
  "phoneChat.settings.turnOn": "Turn on",
  "phoneChat.settings.turnOff": "Turn off",
  "phoneChat.settings.scan": "Scan this code with the camera of your phone",
  "phoneChat.settings.networkLocal": "Same Wi-Fi",
  "phoneChat.settings.networkTailscale": "Tailscale",
  "phoneChat.settings.linkLabel": "Phone chat link",
  "phoneChat.settings.copy": "Copy link",
  "phoneChat.settings.copyFailed": "Could not copy the link.",
  "phoneChat.settings.privacy":
    "Each person with this code can read your chats, give work to your bots and approve it. Do not share it. On the same Wi-Fi the page is not encrypted, so use only a network that you trust. Tailscale encrypts the connection.",
  "phoneChat.settings.awake": "This computer must be on, awake and running BrewBot.",
  "phoneChat.settings.noNetwork": "This computer is not on a network that a phone can reach.",
  "phoneChat.settings.checkAgain": "Check again",
  "phoneChat.settings.newCode": "New code",
  "phoneChat.settings.newCodeTitle": "Make a new code?",
  "phoneChat.settings.newCodeDescription": "All connected phones lose access until they scan the new code.",
  "phoneChat.settings.turnOffTitle": "Turn off phone chat?",
  "phoneChat.settings.turnOffDescription": "All connected phones lose access.",
  "phoneChat.settings.failed": "Could not change phone chat. Try again.",
  "phoneChat.settings.loading": "Loading phone chat…",

  "phoneChat.unpaired.title": "Connect this phone",
  "phoneChat.unpaired.description":
    "On your computer, open BrewBot, then Settings > Phone chat. Scan the code there with the camera of this phone.",
  "phoneChat.loading": "Loading…",
  "phoneChat.empty": "No bots yet. Make one in BrewBot on your computer.",
  "phoneChat.offline": "Cannot reach your computer. Trying again…",
  "phoneChat.missing": "This chat is no longer available.",
  "phoneChat.refused": "BrewBot could not open this chat. Trying again…",
  "phoneChat.working": "Working…",
  "phoneChat.waitsForComputer": "A bot waits for an answer. Open BrewBot on your computer to answer.",
  "phoneChat.older": "Show older messages",
  "phoneChat.members": "Bots in this channel",
  "phoneChat.placeholder": "Write a message",
  "phoneChat.send": "Send",
  "phoneChat.sendFailed": "The message was not sent. Try again.",
  "phoneChat.sendRefused":
    "The bot did not take the message. Open it in BrewBot on your computer. It can need a sign-in.",
  "phoneChat.failed": "Failed",
  "phoneChat.files": {
    one: "{count} file. Open it on your computer.",
    other: "{count} files. Open them on your computer.",
  },
  "phoneChat.work.title": "Work",
  "phoneChat.work.missing": "The Work of this project is no longer available.",
  "phoneChat.work.failed": "The work was not approved. Try again.",
  "phoneChat.pin.title": "Add to the home screen",
  "phoneChat.pin.description":
    "Open the menu of your browser (on iPhone: Share), then select Add to Home Screen. Select Done here when BrewBot is on your home screen.",
  "phoneChat.unread": { one: "{count} unread message", other: "{count} unread messages" },
});

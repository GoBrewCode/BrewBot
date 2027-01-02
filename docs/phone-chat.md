# Phone chat

Phone chat lets a phone use the chats of this computer in its browser. It needs no account, no Signal
server and no phone app. It is off until a person turns it on in **Settings > Phone chat**.

## Use it

1. In BrewBot on the computer, open **Settings > Phone chat** and select **Turn on**.
2. Scan the code with the camera of the phone. The phone opens the chat page and keeps the access.
3. Open a bot or a channel and write. In a channel, tap a name to tag that bot.
4. When Harness is on, open a channel and select **Work** to see the work items of that project and to
   approve the ones that wait.
5. To open the page like an app, select the phone icon in the list of chats and add the page to the home
   screen from the menu of the browser. On Android, the page can open in a browser tab, because the
   connection is HTTP.

- **Same Wi-Fi** works when the phone and the computer are on one network.
- **Computer name** uses the name of the computer, like `macbook-pro.local`. The numbered address
  can change when the router gives a new one; the name stays, so the page keeps working without a
  new scan. iPhones resolve the name well. Some Android phones and some routers do not resolve it,
  so the numbered codes stay in the list.
- **Tailscale** works from any place, when both devices are in the same tailnet.
- The computer must be on, awake and running BrewBot. A firewall can ask to allow incoming connections.
- When you make a new code, scan the code again. Then remove the home screen icon and add it again.
  With a numbered code, scan again after the address changed too; the computer name survives an
  address change, and on macOS it comes from the Bonjour name (LocalHostName) so it stays stable.
  Windows and Linux use `hostname()`, which can follow a router-assigned name.
- The page says when a code it has is no longer valid.
- The page keeps the chat list and the text a person writes only in its memory while it is open. It
  stores no chat content on the phone.

## The page

- The list of chats opens first, with the name, the last message, the time and the number of unread
  messages of every chat.
- Messages of different days have a day divider between them. A chat with no messages says so and
  invites the first message.
- When the reader is in older messages, a new message does not move the page. A button jumps to the
  newest message.
- The text a person writes grows with its content up to a limit, also in a browser without
  `field-sizing`.
- When the keyboard of the phone opens, the page follows the visible height of the browser.
- The note about the home screen has its own steps for iPhone and iPad (Share) and for Android
  (menu of Chrome).
- Every button on the page has a touch target of at least 44 by 44.

## Limits

- The page shows text. It shows the number of files, not the files.
- The Work page shows and approves work items. A person edits, moves or removes them on the computer.
- A person answers command approvals and question cards on the computer. The page tells when a bot waits.
- It has no notifications. It reads new messages each 2 seconds while it is open.

## Threat model

`src/main/phone-chat/phone-chat-server.ts` opens a port on all IPv4 interfaces.

- A person with the code can read all visible chats and work items, give work to the bots and approve it.
  The bots have access to this computer. The code is a random 256-bit token. **New code** and **Turn off** end the access of all phones.
- The token is in the fragment of the link, so the browser does not send it in an address. The page sends
  it in the `Authorization` header. The host compares it in constant time and stores it encrypted.
- The page removes the token from the address after it reads it. While the note about the home screen is
  open, the address has the token, because an iPhone saves only the address for the icon. A person who
  shares the link of that icon shares the access.
- The host closes a connection from an address that is not private, Tailscale or loopback.
- Without the token, the port gives only the static page. The API has six operations: list the chats, read
  a page, mark as read, send text, read the work items of a channel, and approve work items. An approval
  names the revision that the phone showed, and counts as one of the person at this computer. The API
  gives no settings, files, paths of work items, command approvals or provider data.
- The connection is HTTP. A person on the same Wi-Fi who can read its traffic can see the chats and the
  token. The Settings page says so. Tailscale encrypts its connection.

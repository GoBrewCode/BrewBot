# Phone chat

Phone chat lets a phone use the chats of this computer in its browser. It needs no account, no Signal
server and no phone app. It is off until a person turns it on in **Settings > Phone chat**.

## Use it

1. In BrewBot on the computer, open **Settings > Phone chat** and select **Turn on**.
2. Scan the code with the camera of the phone. The phone opens the chat page and keeps the access.
3. Open a bot or a channel and write. In a channel, tap a name to tag that bot.

- **Same Wi-Fi** works when the phone and the computer are on one network.
- **Tailscale** works from any place, when both devices are in the same tailnet.
- The computer must be on, awake and running BrewBot. A firewall can ask to allow incoming connections.
- When the address of the computer changes, scan the code again.

## Limits

- The page shows text. It shows the number of files, not the files.
- A person answers approvals and question cards on the computer. The page tells when a bot waits.
- It has no notifications. It reads new messages each 2 seconds while it is open.

## Threat model

`src/main/phone-chat/phone-chat-server.ts` opens a port on all IPv4 interfaces.

- A person with the code can read all visible chats and give work to the bots, which have access to this
  computer. The code is a random 256-bit token. **New code** and **Turn off** end the access of all phones.
- The token is in the fragment of the link, so the browser does not send it in an address. The page sends
  it in the `Authorization` header. The host compares it in constant time and stores it encrypted.
- The host closes a connection from an address that is not private, Tailscale or loopback.
- Without the token, the port gives only the static page. The API has four operations: list the chats, read
  a page, mark as read, and send text. It gives no settings, files, approvals or provider data.
- The connection is HTTP. A person on the same Wi-Fi who can read its traffic can see the chats and the
  token. The Settings page says so. Tailscale encrypts its connection.

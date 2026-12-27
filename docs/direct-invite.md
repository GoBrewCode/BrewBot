# Invite people

Another person can join the server on your computer from their own BrewBot. No account service is necessary.

Both computers need this version of BrewBot or a later one, and the same Wi-Fi or the same Tailscale network.

## Invite

1. Open the server menu and select **Server settings**, then **Members**.
2. Turn on **Publish this server**.
3. Select **Member** or **Admin**, then **Create link**. An admin can also use Office and Harness.
4. Send the link to one person. A one-time link expires after 24 hours.

A server can have three people, the owner included.

## Join

1. Open the server menu and select **Add remote server**.
2. Paste the link, select **Review invite**, then **Connect**.

The server stays in the server menu. It is online while BrewBot is open on the computer of the owner, and it
connects again by itself.

## Change a name

In **Members**, open the menu of the person and select **Rename**. A member can rename themselves, and an admin can
rename each member. Only the owner can change the name of the owner, on their own computer. Both computers need a
version of BrewBot with this function.

## Remove a person

In **Members**, open the menu of the person and remove them. The other people keep their access. Turn off
**Publish this server** to disconnect all of them.

## How it connects

BrewBot opens one port that accepts only private and Tailscale addresses. The connection uses TLS 1.3. The link
contains the fingerprint of the certificate, so BrewBot refuses a different computer at the same address. Treat a
link like a password until the person used it.

The port opens again when BrewBot starts, until you turn off **Publish this server**.

## If it does not connect

- Allow BrewBot when macOS asks for the local network, or when the firewall of Windows or macOS asks.
- Some guest and office networks block connections between computers. Use Tailscale there.
- If the address of the owner changed, send a new link. The person keeps their name and their messages.

Remote desktop is not available on these servers.

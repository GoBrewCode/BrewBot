import { BlockList, isIPv4 } from "node:net";
import type { NetworkInterfaceInfo } from "node:os";
import type { PhoneChatLink } from "@brewbot/contracts/phone-chat";

const TAILSCALE = new BlockList();
TAILSCALE.addSubnet("100.64.0.0", 10);

const HOME_NETWORK = new BlockList();
HOME_NETWORK.addSubnet("10.0.0.0", 8);
HOME_NETWORK.addSubnet("172.16.0.0", 12);
HOME_NETWORK.addSubnet("192.168.0.0", 16);

const LINK_LOCAL = new BlockList();
LINK_LOCAL.addSubnet("169.254.0.0", 16);

const LOOPBACK = new BlockList();
LOOPBACK.addSubnet("127.0.0.0", 8);

const VIRTUAL_INTERFACE = /^(?:bridge|br-|docker|veth|virbr|vmnet|vEthernet|awdl|llw|ap)/u;
const VPN_INTERFACE = /(?:utun|ppp|ipsec|tun|tap|wg|openvpn|wireguard|vpn)/iu;

export interface PhoneChatAddress {
  address: string;
  network: PhoneChatLink["network"];
}

export interface GatewayAddress {
  address: string;
  network: "local" | "tailscale";
}

export function isPrivateAddress(address: string | undefined): boolean {
  if (!address || !isIPv4(address)) return false;
  return [TAILSCALE, HOME_NETWORK, LINK_LOCAL, LOOPBACK].some((list) => list.check(address));
}

export function phoneChatAddresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): PhoneChatAddress[] {
  const found = Object.entries(interfaces).flatMap(([name, addresses]) =>
    (addresses ?? []).flatMap(({ address, family, internal }): PhoneChatAddress[] => {
      if (internal || family !== "IPv4") return [];
      if (TAILSCALE.check(address)) return [{ address, network: "tailscale" }];
      if (VIRTUAL_INTERFACE.test(name) || VPN_INTERFACE.test(name) || !HOME_NETWORK.check(address)) return [];
      return [{ address, network: "local" }];
    }),
  );
  return [...found.filter((item) => item.network === "local"), ...found.filter((item) => item.network !== "local")];
}

export function gatewayAddresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): GatewayAddress[] {
  const found = Object.entries(interfaces).flatMap(([name, addresses]) =>
    (addresses ?? []).flatMap(({ address, family, internal }): GatewayAddress[] => {
      if (internal || family !== "IPv4") return [];
      if (TAILSCALE.check(address)) return [{ address, network: "tailscale" }];
      if (VIRTUAL_INTERFACE.test(name) || !HOME_NETWORK.check(address)) return [];
      return [{ address, network: "local" }];
    }),
  );
  return [...found.filter((item) => item.network === "local"), ...found.filter((item) => item.network !== "local")];
}

import type { PhoneChatDesktopApi } from "@brewbot/contracts/ipc";
import type { PhoneChatStatus } from "@brewbot/contracts/phone-chat";

export function createMockPhoneChat(): PhoneChatDesktopApi {
  let token: string | null = null;
  const status = (): PhoneChatStatus => ({
    on: token !== null,
    links:
      token === null
        ? []
        : [
            { url: `http://192.168.1.20:52818/#${token}`, network: "local" },
            { url: `http://macbook-pro.local:52818/#${token}`, network: "name" },
          ],
    portMoved: false,
  });
  return {
    get: async () => status(),
    create: async () => {
      token = crypto.randomUUID().replaceAll("-", "");
      return status();
    },
    remove: async () => {
      token = null;
      return status();
    },
  };
}

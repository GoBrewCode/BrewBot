import { runCauseEffect } from "../../backend/effect-boundary";
import type { PhoneChatServer } from "../phone-chat/phone-chat-server";
import { handler, type IpcGroupHandlers } from "./define-ipc-group";

export interface PhoneChatIpcDependencies {
  phoneChat: PhoneChatServer;
}

export function phoneChatIpcHandlers({ phoneChat }: PhoneChatIpcDependencies): Pick<IpcGroupHandlers, "phoneChat"> {
  return {
    phoneChat: {
      get: handler(() => runCauseEffect(phoneChat.status())),
      create: handler(() => runCauseEffect(phoneChat.create())),
      remove: handler(() => runCauseEffect(phoneChat.remove())),
    },
  };
}

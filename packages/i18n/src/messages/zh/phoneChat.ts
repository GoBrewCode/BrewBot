import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "扫描的代码已失效。请扫描新代码。",
  "phoneChat.chatEmpty": "还没有消息，来写第一条吧。",
  "phoneChat.jumpToLatest": "跳到最新消息",
  "phoneChat.pin.ios": "iPhone：点「分享」，再点「添加到主屏幕」。iPad：打开 Safari 的菜单，选「添加到主屏幕」。",
  "phoneChat.pin.android": "打开 Chrome 的菜单，选「添加到主屏幕」，再点「安装」。",
} as const satisfies PartialTranslation<typeof source>;

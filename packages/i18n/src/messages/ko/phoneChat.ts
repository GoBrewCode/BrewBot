import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "스캔한 코드는 더 이상 유효하지 않습니다. 새 코드를 스캔하세요.",
  "phoneChat.chatEmpty": "아직 메시지가 없습니다. 첫 메시지를 보내 보세요.",
  "phoneChat.jumpToLatest": "최신 메시지로 이동",
  "phoneChat.pin.ios":
    "iPhone: 공유를 누르고 홈 화면에 추가를 고르세요. iPad: Safari 메뉴에서 홈 화면에 추가를 고르세요.",
  "phoneChat.pin.android": "Chrome 메뉴를 열고 홈 화면에 추가를 고른 뒤 설치를 고르세요.",
} as const satisfies PartialTranslation<typeof source>;

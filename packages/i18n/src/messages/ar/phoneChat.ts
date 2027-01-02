import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "المسح الرمز ضوئيا لم يعد صالحا. امسح الرمز الجديد ضوئيا.",
  "phoneChat.chatEmpty": "لا توجد رسائل بعد. اكتب أول رسالة.",
  "phoneChat.jumpToLatest": "إلى أحدث رسالة",
  "phoneChat.pin.ios":
    "على آيفون: انقر على زر المشاركة ثم اختر Add to Home Screen. على آيباد: من قائمة Safari اختر Add to Home Screen.",
  "phoneChat.pin.android": "افتح قائمة متصفح كروم، ثم اختر Add to Home screen، ثم Install.",
} as const satisfies PartialTranslation<typeof source>;

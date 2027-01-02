import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/phoneChat";

export const messages = {
  "phoneChat.unpaired.stale": "הקוד שנסרק כבר אינו בתוקף. סרקו את הקוד החדש.",
  "phoneChat.chatEmpty": "אין הודעות עדיין. כתוב את ההודעה הראשונה.",
  "phoneChat.jumpToLatest": "מעבר להודעה האחרונה",
  "phoneChat.pin.ios":
    "באייפון: הקישו על שיתוף ואז הוספה למסך הבית. באייפד: פתחו את תפריט Safari ובחרו הוספה למסך הבית.",
  "phoneChat.pin.android": "פתחו את התפריט של Chrome, בחרו הוספה למסך הבית ואז התקנה.",
} as const satisfies PartialTranslation<typeof source>;

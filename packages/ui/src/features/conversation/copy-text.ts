import type { AppTextKey } from "@brewbot/i18n";
import { currentText } from "../../text";
import { toast } from "../../toast";

export async function copyText(text: string, failureMessage: AppTextKey): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (ok) return true;
  } catch {}
  toast.error(currentText().t(failureMessage), { id: "ui-copy-text" });
  return false;
}

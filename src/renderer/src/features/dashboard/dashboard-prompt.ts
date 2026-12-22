import type { DashboardCard } from "@brewbot/contracts/ipc";
import { currentText } from "@brewbot/ui/text";

export function dashboardUpdatePrompt(card: DashboardCard): string {
  return currentText().t("dashboard.askUpdate.prompt", { title: card.title, id: card.id });
}

import { useCSSVariable } from "uniwind";
import type { OpenBotIcon } from "@/shared/ui/icons";

const TONE_COLORS = {
  muted: "--brewbot-text-grouped-secondary",
  accent: "--brewbot-accent",
  danger: "--brewbot-danger-text",
} as const;

export function RowIcon({ icon: Icon, tone = "muted" }: { icon: OpenBotIcon; tone?: keyof typeof TONE_COLORS }) {
  const color = String(useCSSVariable(TONE_COLORS[tone]));
  return <Icon size={20} color={color} />;
}

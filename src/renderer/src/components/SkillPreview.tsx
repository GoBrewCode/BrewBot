import { SkillPreview as SharedSkillPreview } from "@brewbot/ui/components/SkillPreview";
import type { ComponentProps } from "@solidjs/web";
import { appPort } from "../app/app-port";

export function SkillPreview(props: Omit<ComponentProps<typeof SharedSkillPreview>, "onOpenUrl">) {
  return <SharedSkillPreview {...props} onOpenUrl={(url) => appPort().openUrl(url)} />;
}

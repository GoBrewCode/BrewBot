import type { PageHeaderFrame } from "@brewbot/ui/features/window/PageHeader";
import type { Accessor } from "solid-js";
import { usePlatform } from "../../providers/platform";
import { createNarrowWindow } from "./narrow-window";

export function createPageHeaderFrame(): Accessor<PageHeaderFrame | undefined> {
  const platform = usePlatform();
  const narrow = createNarrowWindow();
  return () => (platform.appInfo() !== null && !narrow() ? "window" : undefined);
}

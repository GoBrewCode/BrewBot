declare module "@brewbot/renderer-preview" {
  import type { JSX } from "@solidjs/web";

  export interface BrewBotPlaygroundProps {
    variant?: "default" | "landing";
    theme?: "dark" | "light";
  }

  export function BrewBotPlayground(props: BrewBotPlaygroundProps): JSX.Element;
}

import { useCSSVariable } from "uniwind";

export function useSignInColors() {
  const surface = useCSSVariable("--brewbot-bg-control-active");
  const brand = useCSSVariable("--brewbot-logo-production");
  const onBrand = useCSSVariable("--brewbot-logo-eye");
  const text = useCSSVariable("--brewbot-text-primary");
  const muted = useCSSVariable("--brewbot-text-muted");
  const danger = useCSSVariable("--brewbot-danger");
  const success = useCSSVariable("--brewbot-success");
  const radius = useCSSVariable("--brewbot-radius-lg");
  return {
    surface: String(surface ?? "#2a2a2a"),
    brand: String(brand ?? "#f5a623"),
    onBrand: String(onBrand ?? "#040007"),
    text: String(text ?? "#ffffff"),
    muted: String(muted ?? "#979797"),
    danger: String(danger ?? "#fd2f3b"),
    success: String(success ?? "#31cf76"),
    radius: Number.parseFloat(String(radius ?? "12")),
  };
}

export type SignInColors = ReturnType<typeof useSignInColors>;

export const SIGN_IN_CONTROL_HEIGHT = 52;

import { APP_LOGO_EYE_COLOR, APP_LOGO_EYE_POINTS, appLogoBody } from "@brewbot/brand/app-logo-shape";
import type { ComponentProps } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Polyline, SvgXml } from "react-native-svg";
import { useCSSVariable } from "uniwind";

import { type AppLogoAnimation, useAppLogoMotion } from "@/features/auth/components/use-app-logo-motion";
import { useText } from "@/shared/lib/text";

export interface AppLogoProps {
  animation?: AppLogoAnimation;
  interactive?: boolean;
  size?: number;
}

const VIEWBOX_SIZE = 240;
const LEFT_EYE_CENTER_X = 103;
const RIGHT_EYE_CENTER_X = 137;
const EYE_CENTER_Y = 155.5;

function resolveColor(value: string | number | undefined, fallback: string): string {
  return String(value ?? fallback);
}

export function AppLogo({ animation = "none", interactive = false, size = VIEWBOX_SIZE }: AppLogoProps) {
  const { t } = useText();
  const backgroundColor = resolveColor(useCSSVariable("--brewbot-logo-production"), "#5cb050");
  const { handlePressIn, leftEyeAnimatedStyle, rightEyeAnimatedStyle } = useAppLogoMotion({ animation, size });
  const eyeLayerStyle = {
    height: size,
    left: 0,
    position: "absolute" as const,
    top: 0,
    width: size,
  };
  const eye = (centerX: number, points: string, animatedStyle: ComponentProps<typeof Animated.View>["style"]) => (
    <Animated.View
      pointerEvents="none"
      style={[
        eyeLayerStyle,
        { transformOrigin: [(centerX * size) / VIEWBOX_SIZE, (EYE_CENTER_Y * size) / VIEWBOX_SIZE, 0] },
        animatedStyle,
      ]}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}>
        <Polyline
          points={points}
          fill="none"
          stroke={APP_LOGO_EYE_COLOR}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={9.5}
        />
      </Svg>
    </Animated.View>
  );

  const logo = (
    <View
      style={{ height: size, width: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml
        width={size}
        height={size}
        xml={`<svg viewBox="0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}">${appLogoBody(backgroundColor)}</svg>`}
      />

      {eye(LEFT_EYE_CENTER_X, APP_LOGO_EYE_POINTS.left, leftEyeAnimatedStyle)}

      {eye(RIGHT_EYE_CENTER_X, APP_LOGO_EYE_POINTS.right, rightEyeAnimatedStyle)}
    </View>
  );

  if (!interactive) return logo;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("mobile.auth.logo.animate")}
      accessibilityHint={t("mobile.auth.logo.animateHint")}
      onPressIn={handlePressIn}
      pressRetentionOffset={12}
    >
      {logo}
    </Pressable>
  );
}

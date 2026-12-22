import { useThemeColor } from "heroui-native/hooks";
import { View } from "react-native";
import type { BrewBotIcon } from "@/shared/ui/icons";

export function CreditRowIcon({ icon: Icon }: { icon: BrewBotIcon }) {
  const [foreground] = useThemeColor(["foreground"]);
  return (
    <View className="mr-1">
      <Icon color={foreground} size={22} />
    </View>
  );
}

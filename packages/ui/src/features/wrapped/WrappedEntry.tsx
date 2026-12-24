import { DropdownMenu } from "../../complex";
import { Play } from "../../icons";
import { useText } from "../../text";

export interface WrappedEntryProps {
  year: number;
  onOpen: () => void;
}

export function WrappedMenuCard(props: WrappedEntryProps) {
  const { t } = useText();
  return (
    <div class="wrapped-menu-card">
      <div class="wrapped-menu-row">
        <span class="wrapped-menu-tile" aria-hidden="true">
          {String(props.year).slice(-2)}
        </span>
        <span class="wrapped-menu-label" aria-hidden="true">
          {t("wrapped.entry.menu")}
        </span>
        <DropdownMenu.Item
          class="wrapped-menu-play"
          aria-label={t("wrapped.entry.menuLabel")}
          onSelect={() => props.onOpen()}
        >
          <Play aria-hidden="true" />
          {t("wrapped.entry.menuPlay")}
        </DropdownMenu.Item>
      </div>
    </div>
  );
}

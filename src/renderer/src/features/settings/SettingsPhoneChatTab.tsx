import type { PhoneChatLink, PhoneChatStatus } from "@brewbot/contracts/phone-chat";
import {
  Button,
  ConfirmDialog,
  CopyButton,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
  QrCode,
  RefreshCw,
  SettingsSection,
  Smartphone,
  Spinner,
  Text,
} from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { appPort } from "../../app/app-port";
import "./settings-phone-chat.css";

type PhoneChatConfirm = "newCode" | "turnOff";

const QR_SIZE = 200;
const REFRESH_MS = 5_000;

export function SettingsPhoneChatTab() {
  const { t, errorMessage } = useText();
  const [status, setStatus] = createSignal<PhoneChatStatus | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [confirm, setConfirm] = createSignal<PhoneChatConfirm | null>(null);

  const change = async (action: () => Promise<PhoneChatStatus>) => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await action());
    } catch (cause) {
      setError(errorMessage(cause, t("phoneChat.settings.failed")));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };
  const read = () => void change(appPort().phoneChat.get);
  onSettled(read);
  const timer = setInterval(() => {
    if (!busy() && !confirm())
      void appPort()
        .phoneChat.get()
        .then(setStatus)
        .catch(() => {});
  }, REFRESH_MS);
  onCleanup(() => clearInterval(timer));

  return (
    <SettingsSection title={t("phoneChat.settings.title")}>
      <Show when={error()}>
        {(message) => (
          <div class="settings-phone-chat-error">
            <Text variant="caption" tone="danger" role="alert">
              {message()}
            </Text>
            <Button type="button" size="sm" variant="outline" onClick={read}>
              {t("common.retry")}
            </Button>
          </div>
        )}
      </Show>
      <Show when={status()} fallback={<Show when={busy()}>{<Spinner label={t("phoneChat.settings.loading")} />}</Show>}>
        {(current) => (
          <ItemGroup class="settings-modal-card">
            <Show
              when={current().on}
              fallback={<TurnedOff busy={busy()} onTurnOn={() => change(appPort().phoneChat.create)} />}
            >
              <Item size="spacious">
                <ItemContent>
                  <Show
                    when={current().links.length > 0}
                    fallback={
                      <div class="settings-phone-chat-error">
                        <Text tone="warning">{t("phoneChat.settings.noNetwork")}</Text>
                        <Button type="button" size="sm" variant="outline" disabled={busy()} onClick={read}>
                          {t("phoneChat.settings.checkAgain")}
                        </Button>
                      </div>
                    }
                  >
                    <ItemTitle>{t("phoneChat.settings.scan")}</ItemTitle>
                    <Show when={current().portMoved}>
                      <Text tone="warning" role="alert">
                        {t("phoneChat.settings.portMoved")}
                      </Text>
                    </Show>
                    <div class="settings-phone-chat-links">
                      <For each={current().links} keyed={(link) => link.url}>
                        {(link) => (
                          <PhoneLink link={link()} onCopyError={() => setError(t("phoneChat.settings.copyFailed"))} />
                        )}
                      </For>
                    </div>
                  </Show>
                  <ItemDescription class="settings-phone-chat-text">{t("phoneChat.settings.awake")}</ItemDescription>
                  <ItemDescription class="settings-phone-chat-text">{t("phoneChat.settings.privacy")}</ItemDescription>
                  <div class="settings-phone-chat-actions">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy()}
                      onClick={() => setConfirm("newCode")}
                    >
                      <RefreshCw aria-hidden="true" />
                      {t("phoneChat.settings.newCode")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy()}
                      onClick={() => setConfirm("turnOff")}
                    >
                      {t("phoneChat.settings.turnOff")}
                    </Button>
                  </div>
                </ItemContent>
              </Item>
            </Show>
          </ItemGroup>
        )}
      </Show>
      <ConfirmDialog
        open={confirm() === "newCode"}
        tone="default"
        icon={<RefreshCw />}
        initialFocus="cancel"
        pending={busy()}
        title={t("phoneChat.settings.newCodeTitle")}
        description={t("phoneChat.settings.newCodeDescription")}
        confirmLabel={t("phoneChat.settings.newCode")}
        onCancel={() => setConfirm(null)}
        onConfirm={() => change(appPort().phoneChat.create)}
      />
      <ConfirmDialog
        open={confirm() === "turnOff"}
        initialFocus="cancel"
        pending={busy()}
        title={t("phoneChat.settings.turnOffTitle")}
        description={t("phoneChat.settings.turnOffDescription")}
        confirmLabel={t("phoneChat.settings.turnOff")}
        onCancel={() => setConfirm(null)}
        onConfirm={() => change(appPort().phoneChat.remove)}
      />
    </SettingsSection>
  );
}

function TurnedOff(props: { busy: boolean; onTurnOn: () => void }) {
  const { t } = useText();
  return (
    <Item size="spacious">
      <ItemMedia>
        <Smartphone />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{t("phoneChat.settings.offTitle")}</ItemTitle>
        <ItemDescription class="settings-phone-chat-text">{t("phoneChat.settings.offDescription")}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button type="button" size="sm" loading={props.busy} onClick={props.onTurnOn}>
          {t("phoneChat.settings.turnOn")}
        </Button>
      </ItemActions>
    </Item>
  );
}

function PhoneLink(props: { link: PhoneChatLink; onCopyError: () => void }) {
  const { t } = useText();
  const network = () =>
    props.link.network === "tailscale"
      ? t("phoneChat.settings.networkTailscale")
      : props.link.network === "name"
        ? t("phoneChat.settings.networkName")
        : t("phoneChat.settings.networkLocal");
  return (
    <div class="settings-phone-chat-link">
      <QrCode value={props.link.url} size={QR_SIZE} label={`${t("phoneChat.settings.linkLabel")}: ${network()}`} />
      <Text variant="label-sm">{network()}</Text>
      <Show when={props.link.network === "name"}>
        <Text variant="caption" tone="muted">
          {t("phoneChat.settings.networkNameNote")}
        </Text>
      </Show>
      <Text variant="caption" tone="muted">
        {new URL(props.link.url).host}
      </Text>
      <CopyButton
        value={props.link.url}
        label={t("phoneChat.settings.copy")}
        copiedLabel={t("common.copied")}
        size="sm"
        variant="outline"
        onCopyError={props.onCopyError}
      />
    </div>
  );
}

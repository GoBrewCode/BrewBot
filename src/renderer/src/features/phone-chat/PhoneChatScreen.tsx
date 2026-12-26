import { AppLogo } from "@brewbot/brand";
import { isPhoneChatKind, type PhoneChatSummary, type PhoneChatTarget } from "@brewbot/contracts/phone-chat";
import { isDynamicRecord, isString } from "@brewbot/contracts/runtime-values";
import { Button, Heading, Smartphone, Spinner, Text, UsersRound } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { useText } from "@brewbot/ui/text";
import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { PhoneConversation } from "./PhoneConversation";
import { PhoneWork } from "./PhoneWork";
import { createPoll } from "./phone-chat-poll";
import { type PhoneChatFailure, readChats, showTokenInAddress, takePairingToken } from "./phone-chat-port";
import "./phone-chat.css";

const PRODUCT_NAME = "BrewBot";
const LOGO = import.meta.env.DEV ? "dev" : "production";
const LIST_POLL_MS = 4_000;

interface PhoneChatView extends PhoneChatTarget {
  work: boolean;
}

export function PhoneChatScreen() {
  const token = takePairingToken();
  const [paired, setPaired] = createSignal(token !== null);
  const [target, setTarget] = createSignal<PhoneChatView | null>(viewOf(window.history.state));
  const followHistory = (event: PopStateEvent) => setTarget(viewOf(event.state));
  const reload = () => window.location.reload();
  const fitKeyboard = () => {
    const height = window.visualViewport?.height;
    if (height) document.documentElement.style.setProperty("--phone-chat-height", `${height}px`);
  };
  onSettled(() => {
    window.addEventListener("popstate", followHistory);
    window.addEventListener("hashchange", reload);
    window.visualViewport?.addEventListener("resize", fitKeyboard);
    fitKeyboard();
  });
  onCleanup(() => {
    window.removeEventListener("popstate", followHistory);
    window.removeEventListener("hashchange", reload);
    window.visualViewport?.removeEventListener("resize", fitKeyboard);
  });
  const open = (next: PhoneChatTarget, work = false) => {
    const entry = { kind: next.kind, id: next.id, work };
    window.history.pushState(entry, "");
    setTarget(entry);
  };
  return (
    <main class="phone-chat">
      <Show when={paired() && token} fallback={<NotPaired />}>
        {(key) => (
          <Show
            when={target()}
            keyed
            fallback={<ChatList token={key()} onOpen={(chat) => open(chat)} onUnpaired={() => setPaired(false)} />}
          >
            {(chat) => (
              <Show
                when={chat.work}
                fallback={
                  <PhoneConversation
                    token={key()}
                    target={chat}
                    onBack={() => window.history.back()}
                    onWork={() => open(chat, true)}
                    onUnpaired={() => setPaired(false)}
                  />
                }
              >
                <PhoneWork
                  token={key()}
                  channelId={chat.id}
                  onBack={() => window.history.back()}
                  onUnpaired={() => setPaired(false)}
                />
              </Show>
            )}
          </Show>
        )}
      </Show>
    </main>
  );
}

function NotPaired() {
  const { t } = useText();
  return (
    <section class="phone-chat-notice">
      <AppLogo variant={LOGO} class="phone-chat-logo" />
      <Heading as="h1">{t("phoneChat.unpaired.title")}</Heading>
      <Text tone="muted">{t("phoneChat.unpaired.description")}</Text>
    </section>
  );
}

function ChatList(props: { token: string; onOpen: (target: PhoneChatTarget) => void; onUnpaired: () => void }) {
  const { t, format } = useText();
  const [chats, setChats] = createSignal<PhoneChatSummary[] | null>(null);
  const [failure, setFailure] = createSignal<PhoneChatFailure | null>(null);
  const [pinning, setPinning] = createSignal(false);
  const pinned = window.matchMedia("(display-mode: standalone)").matches;
  const togglePin = () => {
    showTokenInAddress(pinning() ? null : props.token);
    setPinning(!pinning());
  };
  const openChat = (chat: PhoneChatTarget) => {
    showTokenInAddress(null);
    props.onOpen(chat);
  };
  createPoll(LIST_POLL_MS, async () => {
    const answer = await readChats(props.token);
    if (answer.ok) setChats(answer.value);
    else if (answer.failure === "not_paired") props.onUnpaired();
    setFailure(answer.ok ? null : answer.failure);
  });
  const time = (at: string) => {
    const date = new Date(at);
    return date.toDateString() === new Date().toDateString()
      ? format.date(date, { hour: "numeric", minute: "2-digit" })
      : format.date(date, { day: "numeric", month: "short" });
  };
  return (
    <>
      <header class="phone-chat-header">
        <AppLogo variant={LOGO} animation="blink" class="phone-chat-header-logo" />
        <h1 class="phone-chat-title">{PRODUCT_NAME}</h1>
        <Show when={!pinned}>
          <Button
            type="button"
            variant="ghost"
            size="icon-lg"
            class="phone-chat-header-action"
            aria-label={t("phoneChat.pin.title")}
            aria-expanded={pinning() ? "true" : "false"}
            onClick={togglePin}
          >
            <Smartphone />
          </Button>
        </Show>
      </header>
      <Show when={pinning()}>
        <section class="phone-chat-pin">
          <p>{t("phoneChat.pin.description")}</p>
          <Button type="button" size="sm" variant="secondary" onClick={togglePin}>
            {t("common.done")}
          </Button>
        </section>
      </Show>
      <Show when={failure()}>
        <p class="phone-chat-banner" role="status">
          {t("phoneChat.offline")}
        </p>
      </Show>
      <Show
        when={chats()}
        fallback={
          <div class="phone-chat-notice">
            <Spinner label={t("phoneChat.loading")} />
          </div>
        }
      >
        {(list) => (
          <Show when={list().length > 0} fallback={<p class="phone-chat-notice">{t("phoneChat.empty")}</p>}>
            <ul class="phone-chat-list">
              <For each={list()} keyed={(chat) => `${chat.kind}:${chat.id}`}>
                {(chat) => (
                  <li>
                    <Button type="button" variant="ghost" class="phone-chat-row" onClick={() => openChat(chat())}>
                      <Show
                        when={chat().face}
                        fallback={
                          <span class="phone-chat-channel-mark" aria-hidden="true">
                            <UsersRound />
                          </span>
                        }
                      >
                        {(face) => (
                          <AgentAvatar class="phone-chat-avatar" seed={face().seed} hue={face().hue} url={null} />
                        )}
                      </Show>
                      <span class="phone-chat-row-text">
                        <span class="phone-chat-row-name">{chat().name}</span>
                        <span class="phone-chat-row-preview">
                          {chat().working ? t("phoneChat.working") : chat().preview}
                        </span>
                      </span>
                      <span class="phone-chat-row-side">
                        <Show when={chat().at}>{(at) => <span class="phone-chat-time">{time(at())}</span>}</Show>
                        <Show when={chat().unread > 0}>
                          <span class="phone-chat-unread">
                            <span aria-hidden="true">{format.number(chat().unread)}</span>
                            <span class="sr-only">{t("phoneChat.unread", { count: chat().unread })}</span>
                          </span>
                        </Show>
                      </span>
                    </Button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        )}
      </Show>
    </>
  );
}

function viewOf(value: unknown): PhoneChatView | null {
  return isDynamicRecord(value) && isPhoneChatKind(value.kind) && isString(value.id)
    ? { kind: value.kind, id: value.id, work: value.work === true }
    : null;
}

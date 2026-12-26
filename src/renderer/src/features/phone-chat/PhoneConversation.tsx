import type { PhoneChatMessage, PhoneChatPage, PhoneChatTarget } from "@brewbot/contracts/phone-chat";
import type { AppTextKey } from "@brewbot/i18n";
import { ArrowUp, Badge, Bubble, BubbleContent, Button, ChevronLeft, IconButton, Spinner, Textarea } from "@brewbot/ui";
import { MarkdownMessageText } from "@brewbot/ui/features/conversation/MarkdownMessageText";
import { useText } from "@brewbot/ui/text";
import { createSignal, For, Show } from "solid-js";
import { withLatestMessages } from "./phone-chat-messages";
import { createPoll } from "./phone-chat-poll";
import { markRead, newMessageId, type PhoneChatFailure, readPage, sendText } from "./phone-chat-port";

const CHAT_POLL_MS = 2_000;
export const FAILURE_TEXT = {
  not_paired: "phoneChat.offline",
  offline: "phoneChat.offline",
  missing: "phoneChat.missing",
  refused: "phoneChat.refused",
} as const satisfies Record<PhoneChatFailure, AppTextKey>;

interface PhoneConversationProps {
  token: string;
  target: PhoneChatTarget;
  onBack: () => void;
  onWork: () => void;
  onUnpaired: () => void;
}

export function PhoneConversation(props: PhoneConversationProps) {
  const { t } = useText();
  const [page, setPage] = createSignal<PhoneChatPage | null>(null);
  const [messages, setMessages] = createSignal<readonly PhoneChatMessage[]>([]);
  const [olderCursor, setOlderCursor] = createSignal<string | null>(null);
  const [loadingOlder, setLoadingOlder] = createSignal(false);
  const [failure, setFailure] = createSignal<PhoneChatFailure | null>(null);
  const [draft, setDraft] = createSignal("");
  const [sending, setSending] = createSignal(false);
  const [sendFailure, setSendFailure] = createSignal<PhoneChatFailure | null>(null);
  let shown: readonly PhoneChatMessage[] = [];
  let readThrough: string | null = null;
  let attempt = { text: "", id: "" };

  const show = (next: readonly PhoneChatMessage[]) => {
    shown = next;
    setMessages(next);
  };
  const fail = (next: PhoneChatFailure) => {
    if (next === "not_paired") props.onUnpaired();
    setFailure(next);
  };

  const refresh = createPoll(CHAT_POLL_MS, async () => {
    const answer = await readPage(props.token, props.target, null);
    if (!answer.ok) return fail(answer.failure);
    const latest = answer.value;
    const next = withLatestMessages(shown, latest.messages);
    if (next.length === latest.messages.length) setOlderCursor(latest.olderCursor);
    show(next);
    setPage(latest);
    setFailure(null);
    if (latest.readThrough === null || latest.readThrough === readThrough) return;
    const marked = await markRead(props.token, props.target, latest.readThrough);
    if (marked.ok) readThrough = latest.readThrough;
  });

  const loadOlder = async () => {
    const cursor = olderCursor();
    if (cursor === null || loadingOlder()) return;
    setLoadingOlder(true);
    const answer = await readPage(props.token, props.target, cursor);
    setLoadingOlder(false);
    if (!answer.ok) return fail(answer.failure);
    const known = new Set(shown.map((message) => message.id));
    setOlderCursor(answer.value.olderCursor);
    show([...answer.value.messages.filter((message) => !known.has(message.id)), ...shown]);
  };

  const send = async () => {
    const text = draft().trim();
    if (!text || sending()) return;
    if (attempt.text !== text) attempt = { text, id: newMessageId() };
    setSending(true);
    setSendFailure(null);
    const answer = await sendText(props.token, props.target, text, attempt.id);
    setSending(false);
    if (!answer.ok) {
      if (answer.failure === "not_paired") props.onUnpaired();
      setSendFailure(answer.failure);
      return;
    }
    attempt = { text: "", id: "" };
    setDraft("");
    await refresh();
  };

  const mention = (name: string) => setDraft((current) => `@${name} ${current.replace(/^@\S*\s*/u, "")}`);

  return (
    <>
      <header class="phone-chat-header">
        <IconButton variant="ghost" size="icon-lg" label={t("common.back")} onClick={props.onBack}>
          <ChevronLeft />
        </IconButton>
        <h1 class="phone-chat-title">{page()?.name ?? ""}</h1>
        <Show when={(page()?.toApprove ?? null) !== null}>
          <Button type="button" size="sm" variant="secondary" class="phone-chat-header-action" onClick={props.onWork}>
            {t("phoneChat.work.title")}
            <Show when={page()?.toApprove}>
              {(count) => <Badge variant="warning-light">{t("slpcBoard.org.waiting", { count: count() })}</Badge>}
            </Show>
          </Button>
        </Show>
      </header>
      <Show when={failure()}>
        {(reason) => (
          <p class="phone-chat-banner" role="status">
            {t(FAILURE_TEXT[reason()])}
          </p>
        )}
      </Show>
      <div class="phone-chat-scroll">
        <div class="phone-chat-messages">
          <Show when={olderCursor() !== null}>
            <Button type="button" size="sm" variant="ghost" loading={loadingOlder()} onClick={() => void loadOlder()}>
              {t("phoneChat.older")}
            </Button>
          </Show>
          <Show when={page() === null && failure() === null}>
            <Spinner label={t("phoneChat.loading")} />
          </Show>
          <For each={messages()} keyed={(message) => message.id}>
            {(message) => <PhoneMessage message={message()} named={props.target.kind === "channel"} />}
          </For>
          <Show when={page()?.working}>
            <p class="phone-chat-status" role="status">
              {t("phoneChat.working")}
            </p>
          </Show>
          <Show when={page()?.waitsForComputer}>
            <p class="phone-chat-status phone-chat-waiting" role="status">
              {t("phoneChat.waitsForComputer")}
            </p>
          </Show>
        </div>
      </div>
      <form
        class="phone-chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Show when={(page()?.members.length ?? 0) > 0}>
          <fieldset class="phone-chat-members" aria-label={t("phoneChat.members")}>
            <For each={page()?.members ?? []}>
              {(name) => (
                <Button type="button" size="sm" variant="secondary" onClick={() => mention(name)}>
                  @{name}
                </Button>
              )}
            </For>
          </fieldset>
        </Show>
        <Show when={sendFailure()}>
          {(reason) => (
            <p class="phone-chat-send-error" role="alert">
              {reason() === "refused" ? t("phoneChat.sendRefused") : t("phoneChat.sendFailed")}
            </p>
          )}
        </Show>
        <div class="phone-chat-composer-row">
          <Textarea
            class="phone-chat-input"
            rows={1}
            value={draft()}
            placeholder={t("phoneChat.placeholder")}
            aria-label={t("phoneChat.placeholder")}
            readonly={sending()}
            onValueChange={setDraft}
          />
          <IconButton
            type="submit"
            variant="default"
            size="icon-lg"
            label={t("phoneChat.send")}
            loading={sending()}
            disabled={!draft().trim()}
          >
            <ArrowUp />
          </IconButton>
        </div>
      </form>
    </>
  );
}

function PhoneMessage(props: { message: PhoneChatMessage; named: boolean }) {
  const { t, format } = useText();
  return (
    <article class="phone-chat-message" data-mine={props.message.mine ? "" : undefined}>
      <Show when={props.named && !props.message.mine}>
        <span class="phone-chat-author">{props.message.author}</span>
      </Show>
      <Bubble variant={props.message.mine ? "default" : "secondary"} align={props.message.mine ? "end" : "start"}>
        <BubbleContent>
          <Show when={props.message.text}>
            <MarkdownMessageText
              body={props.message.text}
              agents={[]}
              agentReply={!props.message.mine}
              streaming={props.message.streaming}
              imagesAsLinks
              remoteContent={false}
              onSelectAgent={() => undefined}
              onOpenLink={(url) => window.open(url, "_blank", "noopener,noreferrer")}
            />
          </Show>
          <Show when={props.message.files > 0}>
            <p class="phone-chat-files">{t("phoneChat.files", { count: props.message.files })}</p>
          </Show>
        </BubbleContent>
      </Bubble>
      <span class="phone-chat-time">
        {props.message.failed
          ? t("phoneChat.failed")
          : format.date(new Date(props.message.at), { hour: "numeric", minute: "2-digit" })}
      </span>
    </article>
  );
}

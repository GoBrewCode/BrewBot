import type { PhoneChatMessage, PhoneChatPage, PhoneChatTarget } from "@brewbot/contracts/phone-chat";
import type { AppTextKey } from "@brewbot/i18n";
import { ArrowUp, Badge, Bubble, BubbleContent, Button, ChevronLeft, IconButton, Spinner, Textarea } from "@brewbot/ui";
import { MarkdownMessageText } from "@brewbot/ui/features/conversation/MarkdownMessageText";
import { useText } from "@brewbot/ui/text";
import { type Accessor, createEffect, createSignal, For, flush, onSettled, Show } from "solid-js";
import { reconcileMessages } from "./phone-chat-messages";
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
  draft: Accessor<string>;
  onDraft: (text: string) => void;
  attempt: Accessor<PhoneChatAttempt>;
  onAttempt: (value: PhoneChatAttempt) => void;
  onBack: () => void;
  onWork: () => void;
  onUnpaired: () => void;
}

export interface PhoneChatAttempt {
  text: string;
  id: string;
}

export function PhoneConversation(props: PhoneConversationProps) {
  const { t, format } = useText();
  const [page, setPage] = createSignal<PhoneChatPage | null>(null);
  const [messages, setMessages] = createSignal<readonly PhoneChatMessage[]>([]);
  const [olderCursor, setOlderCursor] = createSignal<string | null>(null);
  const [loadingOlder, setLoadingOlder] = createSignal(false);
  const [failure, setFailure] = createSignal<PhoneChatFailure | null>(null);
  const [sending, setSending] = createSignal(false);
  const [sendFailure, setSendFailure] = createSignal<PhoneChatFailure | null>(null);
  const [stuckToLatest, setStuckToLatest] = createSignal(true);
  const setDraft = (text: string) => props.onDraft(text);
  let shown: readonly PhoneChatMessage[] = [];
  let readThrough: string | null = null;
  let scroll: HTMLDivElement | undefined;
  let input: HTMLTextAreaElement | undefined;

  const show = (next: readonly PhoneChatMessage[]) => {
    const anchor = stuckToLatest() ? null : anchorOf(scroll);
    shown = next;
    setMessages(next);
    if (stuckToLatest()) {
      scroll?.scrollTo({ top: 0 });
      return;
    }
    if (anchor) {
      flush();
      if (anchor.el.isConnected && scroll) scroll.scrollTop += anchor.el.getBoundingClientRect().top - anchor.top;
    }
  };
  const fail = (next: PhoneChatFailure) => {
    if (next === "not_paired") props.onUnpaired();
    setFailure(next);
  };

  const refresh = createPoll(CHAT_POLL_MS, async (current) => {
    const answer = await readPage(props.token, props.target, null);
    if (!current()) return;
    if (!answer.ok) return fail(answer.failure);
    const latest = answer.value;
    const joined = await reconcileMessages(
      async (before) => {
        const page = await readPage(props.token, props.target, before);
        return page.ok ? page.value : latest;
      },
      shown,
      latest,
    );
    if (!current()) return;
    if (page() === null || joined.restart) setOlderCursor(joined.olderCursor);
    show(joined.messages);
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
    const text = props.draft().trim();
    if (!text || sending()) return;
    const previous = props.attempt();
    const current = previous.text === text ? previous : { text, id: newMessageId() };
    if (previous.text !== text) props.onAttempt(current);
    setSending(true);
    setSendFailure(null);
    const typed = props.draft();
    const answer = await sendText(props.token, props.target, text, current.id);
    setSending(false);
    if (!answer.ok) {
      if (answer.failure === "not_paired") props.onUnpaired();
      setSendFailure(answer.failure);
      return;
    }
    if (props.attempt().id === current.id) props.onAttempt({ text: "", id: "" });
    if (props.draft() === typed) setDraft("");
    await refresh();
  };

  const mention = (name: string) => {
    const rest = props.draft().trimStart();
    if (!rest.startsWith("@")) return props.onDraft(`@${name} ${rest}`);
    const members = page()?.members ?? [];
    const kept = Math.max(
      0,
      ...members
        .filter(
          (member) =>
            rest.slice(1, 1 + member.length).toLowerCase() === member.toLowerCase() &&
            !/^[\p{L}\p{N}_'’-]/u.test(rest.slice(1 + member.length)),
        )
        .map((member) => member.length),
    );
    const after = kept > 0 ? rest.slice(2 + kept).trimStart() : rest.replace(/^@\S*\s*/u, "");
    props.onDraft(after ? `@${name} ${after}` : `@${name} `);
  };

  const grow = () => {
    if (!input || CSS.supports("field-sizing: content")) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  };
  createEffect(
    () => props.draft(),
    () => queueMicrotask(grow),
  );

  onSettled(() => {
    const follow = () => setStuckToLatest(scroll === undefined || scroll.scrollTop > -80);
    scroll?.addEventListener("scroll", follow, { passive: true });
  });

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
      <div class="phone-chat-scroll" ref={scroll}>
        <div class="phone-chat-messages">
          <Show when={olderCursor() !== null}>
            <Button type="button" size="sm" variant="ghost" loading={loadingOlder()} onClick={() => void loadOlder()}>
              {t("phoneChat.older")}
            </Button>
          </Show>
          <Show when={page() === null && failure() === null}>
            <Spinner label={t("phoneChat.loading")} />
          </Show>
          <Show when={messages().length === 0 && page() !== null}>
            <p class="phone-chat-empty">{t("phoneChat.chatEmpty")}</p>
          </Show>
          <For each={messages()} keyed={(message) => message.id}>
            {(message) => (
              <>
                <Show when={dayChanged(messages(), message())}>
                  <p class="phone-chat-day">
                    {format.date(new Date(message().at), { weekday: "long", day: "numeric", month: "long" })}
                  </p>
                </Show>
                <PhoneMessage message={message()} named={props.target.kind === "channel"} />
              </>
            )}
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
        <Show when={!stuckToLatest()}>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            class="phone-chat-latest"
            onClick={() => {
              setStuckToLatest(true);
              scroll?.scrollTo({ top: 0 });
            }}
          >
            {t("phoneChat.jumpToLatest")}
          </Button>
        </Show>
        <div class="phone-chat-composer-row">
          <Textarea
            class="phone-chat-input"
            ref={input}
            rows={1}
            value={props.draft()}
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
            disabled={!props.draft().trim()}
          >
            <ArrowUp />
          </IconButton>
        </div>
      </form>
    </>
  );
}

function anchorOf(scroll: HTMLDivElement | undefined): { el: Element; top: number } | null {
  if (!scroll) return null;
  const view = scroll.getBoundingClientRect().top;
  const el = [...scroll.querySelectorAll(".phone-chat-message, .phone-chat-day")].find(
    (item) => item.getBoundingClientRect().bottom > view,
  );
  return el ? { el, top: el.getBoundingClientRect().top } : null;
}

function dayChanged(messages: readonly PhoneChatMessage[], message: PhoneChatMessage): boolean {
  const at = messages.indexOf(message);
  const before = at > 0 ? messages[at - 1] : undefined;
  return !before || new Date(before.at).toDateString() !== new Date(message.at).toDateString();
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

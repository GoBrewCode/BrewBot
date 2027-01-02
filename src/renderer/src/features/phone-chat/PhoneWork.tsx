import type { SlpcListItem } from "@brewbot/contracts/ipc";
import { Badge, Button, ChevronLeft, IconButton, Spinner } from "@brewbot/ui";
import { SECTION_KEY, TONE_VARIANT } from "@brewbot/ui/features/slpc-board/SlpcItemList";
import {
  approveEntries,
  awaitsApproval,
  SLPC_SECTIONS,
  STATE_KEY,
  sectionOf,
  settleApprove,
  stateTone,
} from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { useText } from "@brewbot/ui/text";
import { createSignal, For, Show } from "solid-js";
import { FAILURE_TEXT } from "./PhoneConversation";
import { createPoll } from "./phone-chat-poll";
import { approveWork, type PhoneChatFailure, readWork } from "./phone-chat-port";

const WORK_POLL_MS = 4_000;

export function PhoneWork(props: { token: string; channelId: string; onBack: () => void; onUnpaired: () => void }) {
  const { t, format, sourceText } = useText();
  const [items, setItems] = createSignal<readonly SlpcListItem[] | null>(null);
  const [failure, setFailure] = createSignal<PhoneChatFailure | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [approveFailed, setApproveFailed] = createSignal(false);
  const [errors, setErrors] = createSignal<Readonly<Record<number, string>>>({});

  const refresh = createPoll(WORK_POLL_MS, async (current) => {
    const answer = await readWork(props.token, props.channelId);
    if (!current()) return;
    if (answer.ok) setItems(answer.value);
    else if (answer.failure === "not_paired") props.onUnpaired();
    setFailure(answer.ok ? null : answer.failure);
  });
  const waiting = () => (items() ?? []).filter(awaitsApproval);
  const sections = () =>
    SLPC_SECTIONS.map((section) => ({
      section,
      items: (items() ?? []).filter((item) => sectionOf(item) === section),
    })).filter((entry) => entry.items.length > 0);

  const approve = async (shown: readonly SlpcListItem[]) => {
    if (busy()) return;
    setBusy(true);
    const answer = await approveWork(props.token, props.channelId, approveEntries(shown));
    setApproveFailed(!answer.ok);
    if (answer.ok) setErrors(settleApprove(shown, answer.value).errors);
    else if (answer.failure === "not_paired") props.onUnpaired();
    await refresh();
    setBusy(false);
  };

  return (
    <>
      <header class="phone-chat-header">
        <IconButton variant="ghost" size="icon-lg" label={t("common.back")} onClick={props.onBack}>
          <ChevronLeft />
        </IconButton>
        <h1 class="phone-chat-title">{t("phoneChat.work.title")}</h1>
        <Show when={waiting().length > 1}>
          <Button
            type="button"
            size="sm"
            class="phone-chat-header-action"
            disabled={busy()}
            onClick={() => void approve(waiting())}
          >
            {t("slpcBoard.plan.approveAll", { count: format.number(waiting().length) })}
          </Button>
        </Show>
      </header>
      <Show when={failure()}>
        {(reason) => (
          <p class="phone-chat-banner" role="status">
            {reason() === "missing" ? t("phoneChat.work.missing") : t(FAILURE_TEXT[reason()])}
          </p>
        )}
      </Show>
      <Show when={approveFailed()}>
        <p class="phone-chat-banner" role="alert">
          {t("phoneChat.work.failed")}
        </p>
      </Show>
      <Show
        when={items()}
        fallback={
          <div class="phone-chat-notice">
            <Show when={failure() === null}>
              <Spinner label={t("phoneChat.loading")} />
            </Show>
          </div>
        }
      >
        <Show when={sections().length > 0} fallback={<p class="phone-chat-notice">{t("slpcBoard.channels.empty")}</p>}>
          <div class="phone-chat-work">
            <For each={sections()} keyed={(entry) => entry.section}>
              {(entry) => (
                <section class="phone-chat-work-section">
                  <h2>{t(SECTION_KEY[entry().section])}</h2>
                  <For each={entry().items} keyed={(item) => item.id}>
                    {(item) => (
                      <article class="phone-chat-work-item">
                        <h3>{item().title}</h3>
                        <div class="phone-chat-work-meta">
                          <span>#{format.number(item().id)}</span>
                          <span>{item().assigneeLabel ?? t("slpcBoard.owner.none")}</span>
                          <Show when={item().state !== "New" || !awaitsApproval(item())}>
                            <Badge variant={TONE_VARIANT[stateTone(item().state)]}>{t(STATE_KEY[item().state])}</Badge>
                          </Show>
                        </div>
                        <Show when={awaitsApproval(item())}>
                          <Show when={item().description}>
                            <p class="phone-chat-work-text">{item().description}</p>
                          </Show>
                          <details class="phone-chat-work-text">
                            <summary>{t("slpcBoard.plan.criteria")}</summary>
                            <p>{item().acceptanceCriteria || t("slpcBoard.plan.noCriteria")}</p>
                          </details>
                          <Button type="button" size="lg" disabled={busy()} onClick={() => void approve([item()])}>
                            {t("slpcBoard.approval.approve")}
                          </Button>
                        </Show>
                        <Show when={errors()[item().id]}>
                          {(code) => (
                            <p class="phone-chat-send-error" role="alert">
                              {sourceText(code())}
                            </p>
                          )}
                        </Show>
                      </article>
                    )}
                  </For>
                </section>
              )}
            </For>
          </div>
        </Show>
      </Show>
    </>
  );
}

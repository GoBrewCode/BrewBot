import type { AppTextKey } from "@brewbot/i18n";
import {
  Badge,
  Button,
  Card,
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  Gauge,
  Heading,
  Minus,
  Spinner,
  Text,
} from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import {
  type OpenFactoryFinding,
  type OpenFactoryReport,
  type OpenFactoryRow,
  openFactoryEvidenceLabel,
  openFactoryFindingLabel,
  openFactoryFindingsOf,
  openFactoryNext,
} from "./openfactory-model";

const STATE_LABEL: Record<OpenFactoryRow["state"], AppTextKey> = {
  pass: "openfactory.state.pass",
  fail: "openfactory.state.fail",
  ask: "openfactory.state.ask",
  skip: "openfactory.state.skip",
};

const LEVEL_LABEL: Record<OpenFactoryFinding["level"], AppTextKey> = {
  problem: "openfactory.level.problem",
  missing: "openfactory.level.missing",
  ask: "openfactory.level.ask",
  warn: "openfactory.level.warn",
  info: "openfactory.level.info",
};

function StateIcon(props: { state: OpenFactoryRow["state"] }) {
  const icon = () => {
    if (props.state === "pass") return <CircleCheck />;
    if (props.state === "skip") return <Minus />;
    if (props.state === "ask") return <CircleQuestionMark />;
    return <CircleX />;
  };
  return (
    <span class="openfactory-state-icon" data-state={props.state} aria-hidden="true">
      {icon()}
    </span>
  );
}

function EvidenceList(props: { evidence: OpenFactoryRow["evidence"] }) {
  return (
    <Show when={props.evidence.length > 0}>
      <ul class="openfactory-evidence">
        <For each={props.evidence}>
          {(item) => (
            <li>
              <span>{item.what}</span>
              <Show when={openFactoryEvidenceLabel(item)}>
                {(label) => <code class="openfactory-evidence-where">{label()}</code>}
              </Show>
            </li>
          )}
        </For>
      </ul>
    </Show>
  );
}

function FindingRow(props: {
  finding: OpenFactoryFinding;
  onCreate?: ((finding: OpenFactoryFinding) => void) | undefined;
}) {
  const { t } = useText();
  return (
    <li class="openfactory-finding" data-level={props.finding.level}>
      <Badge variant={props.finding.level === "problem" ? "destructive-light" : "info-light"}>
        {t(LEVEL_LABEL[props.finding.level])}
      </Badge>
      <span>
        <Show when={openFactoryFindingLabel(props.finding)}>
          {(label) => <code class="openfactory-evidence-where">{label()} </code>}
        </Show>
        {props.finding.message}
      </span>
      <Show when={props.onCreate}>
        {(create) => (
          <Button variant="outline" size="xs" onClick={() => create()(props.finding)}>
            {t("openfactory.next.createTask")}
          </Button>
        )}
      </Show>
    </li>
  );
}

function RowDetails(props: { row: OpenFactoryRow; report: OpenFactoryReport }) {
  const { t } = useText();
  return (
    <div class="openfactory-row-details">
      <Show when={props.row.said}>
        {(said) => (
          <p class="openfactory-said">
            {t("openfactory.answered.prefix")} {said()}
            <Show when={props.row.on}>
              {(on) => <span class="openfactory-said-on"> {t("openfactory.answered.on", { on: on() })}</span>}
            </Show>
          </p>
        )}
      </Show>
      <EvidenceList evidence={props.row.evidence} />
      <Show when={props.row.state === "ask"}>
        <p class="openfactory-ask-note">{t("openfactory.ask.note")}</p>
      </Show>
      <Show when={openFactoryFindingsOf(props.report, props.row.id, props.row.said).length > 0}>
        <ul class="openfactory-findings">
          <For each={openFactoryFindingsOf(props.report, props.row.id, props.row.said)}>
            {(finding) => <FindingRow finding={finding} />}
          </For>
        </ul>
      </Show>
    </div>
  );
}

export interface OpenFactoryRunView {
  runId: number;
  folder: string;
  ranAt: string;
  report: OpenFactoryReport;
}

export function OpenFactoryView(props: {
  runs: readonly OpenFactoryRunView[];
  selected: OpenFactoryRunView | null;
  busy?: boolean | undefined;
  error?: string | undefined;
  canRun: boolean;
  runAgain?: boolean | undefined;
  embedded?: boolean | undefined;
  onRun: () => void;
  onCreateTask?: ((finding: OpenFactoryFinding) => void) | undefined;
  onSelectRun: (runId: number) => void;
  runLabel: (ranAt: string) => string;
}) {
  const { t, format } = useText();
  const report = () => props.selected?.report;
  const score = () => {
    const current = report();
    if (!current) return "";
    return `${format.number(current.met)}/${format.number(current.rows.length)}`;
  };
  const scoreNote = () => {
    const current = report();
    if (!current) return "";
    const parts: string[] = [];
    if (current.onWord > 0) parts.push(t("openfactory.summary.onWord", { count: format.number(current.onWord) }));
    if (current.standardWithout.length > 0)
      parts.push(t("openfactory.summary.leftOut", { count: format.number(current.standardWithout.length) }));
    return parts.length > 0 ? ` (${parts.join(", ")})` : "";
  };
  return (
    <div class="openfactory-page">
      <Show when={props.embedded !== true}>
        <div class="openfactory-head">
          <Heading as="h2" size="lg">
            {t("openfactory.page.title")}
          </Heading>
          <span class="openfactory-grow" />
          <Show when={props.busy}>
            <Spinner size="sm" />
          </Show>
          <Show when={props.canRun}>
            <Button onClick={props.onRun} disabled={props.busy}>
              <Gauge aria-hidden="true" />
              {t(
                props.busy === true
                  ? "openfactory.run.running"
                  : props.runAgain === true
                    ? "openfactory.run.again"
                    : "openfactory.run.button",
              )}
            </Button>
          </Show>
        </div>
      </Show>
      <Show when={props.error}>
        {(error) => (
          <p class="openfactory-error" role="alert">
            {error()}
          </p>
        )}
      </Show>
      <Show
        when={props.selected}
        fallback={
          <Card class="openfactory-empty">
            <Text>{t("openfactory.empty.title")}</Text>
            <Text class="openfactory-empty-hint">{t("openfactory.empty.hint")}</Text>
          </Card>
        }
      >
        {(run) => (
          <>
            <div class="openfactory-summary">
              <Badge variant={run().report.meets ? "success-light" : "warning-light"}>
                {t(run().report.meets ? "openfactory.summary.meets" : "openfactory.summary.gaps")}
              </Badge>
              <Text class="openfactory-score">
                {t("openfactory.summary.score", { score: score() })}
                <Show when={scoreNote() !== undefined}>{scoreNote()}</Show>
              </Text>
              <Show when={run().report.tool}>
                {(tool) => (
                  <Text class="openfactory-meta">
                    {t("openfactory.summary.tool", { tool: tool() })}
                    <span class="openfactory-meta-folder">{run().folder.replace(/^\/Users\/[^/]+/, "~")}</span>
                  </Text>
                )}
              </Show>
            </div>
            <Card class="openfactory-table-card">
              <table class="openfactory-table">
                <thead>
                  <tr>
                    <th scope="col">{t("openfactory.table.criterion")}</th>
                    <th scope="col">{t("openfactory.table.state")}</th>
                    <th scope="col">{t("openfactory.table.evidence")}</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={run().report.rows}>
                    {(row) => (
                      <tr data-state={row.state}>
                        <th scope="row">
                          <span class="openfactory-row-title">
                            {row.title}
                            <Show when={row.own === true}>
                              {" "}
                              <Badge variant="info-light">{t("openfactory.row.own")}</Badge>
                            </Show>
                          </span>
                          <RowDetails row={row} report={run().report} />
                        </th>
                        <td>
                          <span class="openfactory-state">
                            <StateIcon state={row.state} />
                            {t(STATE_LABEL[row.state])}
                          </span>
                        </td>
                        <td>
                          <EvidenceList evidence={row.evidence} />
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </Card>
            <Show when={openFactoryNext(run().report).length > 0}>
              <Card class="openfactory-next-card">
                <Text class="openfactory-next-title">{t("openfactory.next.title")}</Text>
                <ol class="openfactory-findings">
                  <For each={openFactoryNext(run().report)}>
                    {(finding) => <FindingRow finding={finding} onCreate={props.onCreateTask} />}
                  </For>
                </ol>
              </Card>
            </Show>
            <Show when={run().report.rows.some((row) => row.state === "ask")}>
              <Card class="openfactory-ask-card">
                <Text>{t("openfactory.ask.explain")}</Text>
                <Text class="openfactory-empty-hint">{t("openfactory.ask.answerHow")}</Text>
              </Card>
            </Show>
          </>
        )}
      </Show>
      <Show when={props.runs.length > 0}>
        <section class="openfactory-history" aria-label={t("openfactory.history.title")}>
          <Heading as="h3" size="sm">
            {t("openfactory.history.title")}
          </Heading>
          <ul class="openfactory-history-list">
            <For each={props.runs}>
              {(run) => (
                <li data-selected={props.selected?.runId === run.runId ? "" : undefined}>
                  <Button
                    variant="ghost"
                    size="xs"
                    class="openfactory-history-open"
                    onClick={() => props.onSelectRun(run.runId)}
                  >
                    <span class="openfactory-history-when">{props.runLabel(run.ranAt)}</span>
                    <span class="openfactory-history-folder">{run.folder}</span>
                  </Button>
                  <Show when={props.canRun}>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        props.onSelectRun(run.runId);
                        props.onRun();
                      }}
                      disabled={props.busy}
                    >
                      {t("openfactory.history.rerun")}
                    </Button>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
      <Show when={(report()?.departments.length ?? 0) > 0}>
        <section class="openfactory-departments" aria-label={t("openfactory.departments.title")}>
          <Heading as="h3" size="sm">
            {t("openfactory.departments.title")}
          </Heading>
          <ul class="openfactory-department-list">
            <For each={report()?.departments ?? []}>
              {(department) => (
                <li class="openfactory-department" data-meets={department.meets ? "" : undefined}>
                  <span class="openfactory-department-head">
                    <StateIcon state={department.meets ? "pass" : "fail"} />
                    <span class="openfactory-row-title">{department.title}</span>
                    <span class="openfactory-department-score">
                      {t("openfactory.summary.score", {
                        score: `${format.number(department.met)}/${format.number(department.rows.length)}`,
                      })}
                    </span>
                  </span>
                  <Show when={openFactoryNext(department).length > 0}>
                    <ul class="openfactory-findings">
                      <For each={openFactoryNext(department)}>{(finding) => <FindingRow finding={finding} />}</For>
                    </ul>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
    </div>
  );
}

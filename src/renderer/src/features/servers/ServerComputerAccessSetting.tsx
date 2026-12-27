import type { BrewBotDesktopApi, ComputerAccessSetting, TeamPresenceMember } from "@brewbot/contracts/ipc";
import {
  CLIENT_COMPUTER_ACCESS,
  CLIENT_COMPUTER_GRANT_LEVELS,
  CLIENT_COMPUTER_LIMITS,
  type ClientComputerAccess,
  type ClientComputerGrant,
  type ClientComputerGrantLevel,
} from "@brewbot/contracts/team-protocol/client-computer-v1";
import {
  Button,
  DropdownMenu,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsSection,
  Switch,
  Trash2,
} from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { createEffect, createSignal, For, onCleanup, Show, untrack } from "solid-js";

type ServerComputerAccessCalls = Pick<BrewBotDesktopApi["agent"], "getComputerAccess" | "setComputerAccess">;

export interface ServerComputerAccessOptions {
  calls: ServerComputerAccessCalls;
  onServersChanged: BrewBotDesktopApi["servers"]["onEvent"];
  computerUse: boolean;
  channels: boolean;
  grants?: {
    listMembers: (serverId: string) => Promise<TeamPresenceMember[]>;
    chooseFolder: () => Promise<string | null>;
    username: string | undefined;
  };
}

const GRANT_LABEL = {
  read: "server.settings.computerGrantRead",
  edit: "server.settings.computerGrantEdit",
  run: "server.settings.computerGrantRun",
} as const;

const ACCESS_LABEL = {
  ask: "server.settings.computerAccessAsk",
  full: "server.settings.computerAccessFull",
} as const;

export function ServerComputerAccessSetting(
  props: ServerComputerAccessOptions & {
    serverId: string;
    disabled: boolean;
    menuMount: HTMLElement | undefined;
    run: (key: string, action: () => Promise<void>) => Promise<boolean>;
  },
) {
  const { t, errorMessage } = useText();
  const [setting, setSetting] = createSignal<ComputerAccessSetting | null>(null);
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [members, setMembers] = createSignal<TeamPresenceMember[]>([]);
  let generation = 0;

  createEffect(
    () => props.serverId,
    (serverId) => {
      const current = ++generation;
      setSetting(null);
      setLoadError(null);
      setMembers([]);
      loadMembers(serverId, current);
      untrack(() => props.calls)
        .getComputerAccess(serverId)
        .then(
          (next) => {
            if (current === generation) setSetting(next);
          },
          (error: unknown) => {
            if (current === generation)
              setLoadError(errorMessage(error, t("server.settings.computerAccessLoadFailed")));
          },
        );
    },
  );

  function loadMembers(serverId: string, current: number): void {
    untrack(() => props.grants)
      ?.listMembers(serverId)
      .then(
        (next) => {
          if (current === generation) setMembers(next);
        },
        () => undefined,
      );
  }

  function sameSetting(left: ComputerAccessSetting | null, right: ComputerAccessSetting): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  const people = () =>
    members().filter(
      (member) =>
        !member.disabled && member.username.trim().toLowerCase() !== props.grants?.username?.trim().toLowerCase(),
    );
  const personName = (memberId: string) => {
    const member = members().find((person) => person.id === memberId);
    return member?.name || member?.username || memberId;
  };

  async function addGrant(memberId: string): Promise<void> {
    const serverId = props.serverId;
    const path = await props.grants?.chooseFolder();
    const current = setting();
    if (!path || !current || serverId !== props.serverId) return;
    if (current.grants.some((grant) => grant.memberId === memberId && grant.path === path)) return;
    save({ ...current, grants: [...current.grants, { memberId, path, level: "read" }] });
  }

  function changeGrant(changed: ClientComputerGrant, level: ClientComputerGrantLevel | null): void {
    const current = setting();
    if (!current) return;
    save({
      ...current,
      grants: current.grants.flatMap((grant) =>
        grant.memberId !== changed.memberId || grant.path !== changed.path
          ? [grant]
          : level === null
            ? []
            : [{ ...grant, level }],
      ),
    });
  }

  function refresh(): void {
    const current = generation;
    const serverId = props.serverId;
    loadMembers(serverId, current);
    props.calls.getComputerAccess(serverId).then(
      (next) => {
        if (current === generation && next && !sameSetting(setting(), next)) setSetting(next);
      },
      () => undefined,
    );
  }

  onCleanup(untrack(() => props.onServersChanged(refresh)));

  function save(next: ComputerAccessSetting): void {
    const serverId = props.serverId;
    const request = ++generation;
    void props.run("computerAccess", async () => {
      await props.calls.setComputerAccess(next, serverId);
      if (request === generation) setSetting(next);
      const saved = await props.calls.getComputerAccess(serverId);
      if (request === generation) setSetting(saved);
    });
  }

  function rename(current: ComputerAccessSetting, input: HTMLInputElement): void {
    const name = input.value.trim();
    if (name === current.name) return;
    input.value = name || current.name;
    save({ ...current, name });
  }

  const label = (access: ClientComputerAccess | null) => (access === null ? "" : t(ACCESS_LABEL[access]));

  return (
    <Show when={setting() !== null || loadError() !== null}>
      <SettingsSection title={t("server.settings.computerAccessTitle")}>
        <ItemGroup class="settings-modal-card">
          <Item>
            <ItemContent>
              <ItemTitle id="server-settings-computer-access-label">{t("server.settings.computerAccess")}</ItemTitle>
              <ItemDescription>
                {loadError() ??
                  t(
                    props.computerUse
                      ? "server.settings.computerAccessComputerUseDescription"
                      : "server.settings.computerAccessDescription",
                  )}
              </ItemDescription>
            </ItemContent>
            <Show when={setting()}>
              {(current) => (
                <ItemActions>
                  <Switch
                    checked={current().sharing}
                    disabled={props.disabled}
                    onChange={(sharing) => save({ ...current(), sharing })}
                    aria-labelledby="server-settings-computer-access-label"
                  />
                </ItemActions>
              )}
            </Show>
          </Item>
          <Show when={setting()?.sharing ? setting() : null}>
            {(current) => (
              <Item>
                <ItemContent>
                  <ItemTitle id="server-settings-computer-access-mode-label">
                    {t("server.settings.computerAccessMode")}
                  </ItemTitle>
                  <ItemDescription>
                    {current().access === "full"
                      ? t("server.settings.computerAccessFullDescription")
                      : t("server.settings.computerAccessAskDescription")}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Select<ClientComputerAccess>
                    class="settings-modal-select"
                    options={[...CLIENT_COMPUTER_ACCESS]}
                    value={current().access}
                    disabled={props.disabled}
                    placement="bottom-end"
                    onChange={(access) => {
                      if (access !== null && access !== current().access) save({ ...current(), access });
                    }}
                    itemComponent={(item) => <SelectItem item={item.item}>{label(item.item.rawValue)}</SelectItem>}
                  >
                    <SelectTrigger size="sm" aria-labelledby="server-settings-computer-access-mode-label">
                      <SelectValue<ClientComputerAccess>>
                        {(state) => label(state.selectedOption() ?? null)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent mount={props.menuMount} />
                  </Select>
                </ItemActions>
              </Item>
            )}
          </Show>
          <Show when={setting()?.sharing ? setting() : null}>
            {(current) => (
              <Item>
                <ItemContent>
                  <ItemTitle id="server-settings-computer-name-label">{t("server.settings.computerName")}</ItemTitle>
                  <ItemDescription id="server-settings-computer-name-description">
                    {t("server.settings.computerNameDescription")}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Input
                    size="sm"
                    maxlength={CLIENT_COMPUTER_LIMITS.name}
                    value={current().name}
                    disabled={props.disabled}
                    aria-labelledby="server-settings-computer-name-label"
                    aria-describedby="server-settings-computer-name-description"
                    onBlur={(event) => rename(current(), event.currentTarget)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" || event.isComposing) return;
                      event.preventDefault();
                      rename(current(), event.currentTarget);
                    }}
                  />
                </ItemActions>
              </Item>
            )}
          </Show>
          <Show when={props.channels && setting()?.sharing ? setting() : null}>
            {(current) => (
              <Item>
                <ItemContent>
                  <ItemTitle id="server-settings-computer-channels-label">
                    {t("server.settings.computerChannels")}
                  </ItemTitle>
                  <ItemDescription id="server-settings-computer-channels-description">
                    {t("server.settings.computerChannelsDescription")}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Switch
                    checked={current().channels}
                    disabled={props.disabled}
                    onChange={(channels) => save({ ...current(), channels })}
                    aria-labelledby="server-settings-computer-channels-label"
                    aria-describedby="server-settings-computer-channels-description"
                  />
                </ItemActions>
              </Item>
            )}
          </Show>
          <Show when={props.grants && setting()?.sharing ? setting() : null}>
            {(current) => (
              <>
                <Item>
                  <ItemContent>
                    <ItemTitle>{t("server.settings.computerGrants")}</ItemTitle>
                    <ItemDescription>{t("server.settings.computerGrantsDescription")}</ItemDescription>
                  </ItemContent>
                  <Show when={people().length > 0}>
                    <ItemActions>
                      <DropdownMenu.Root placement="bottom-end" gutter={4} modal={false}>
                        <DropdownMenu.Trigger
                          as={Button}
                          size="sm"
                          variant="outline"
                          disabled={props.disabled || current().grants.length >= CLIENT_COMPUTER_LIMITS.grants}
                        >
                          {t("server.settings.computerGrantAdd")}
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal mount={props.menuMount ?? document.body}>
                          <DropdownMenu.Content>
                            <For each={people()}>
                              {(person) => (
                                <DropdownMenu.Item onSelect={() => void addGrant(person.id)}>
                                  {personName(person.id)}
                                </DropdownMenu.Item>
                              )}
                            </For>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </ItemActions>
                  </Show>
                </Item>
                <For each={current().grants}>
                  {(grant) => {
                    const names = () => ({ person: personName(grant.memberId), folder: grant.path });
                    return (
                      <Item>
                        <ItemContent>
                          <ItemTitle>{personName(grant.memberId)}</ItemTitle>
                          <ItemDescription>
                            {grant.path}
                            <Show when={grant.level === "run"}>
                              <br />
                              {t("server.settings.computerGrantRunDescription")}
                            </Show>
                          </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                          <Select<ClientComputerGrantLevel>
                            class="settings-modal-select"
                            options={[...CLIENT_COMPUTER_GRANT_LEVELS]}
                            value={grant.level}
                            disabled={props.disabled}
                            placement="bottom-end"
                            onChange={(level) => {
                              if (level !== null && level !== grant.level) changeGrant(grant, level);
                            }}
                            itemComponent={(item) => (
                              <SelectItem item={item.item}>{t(GRANT_LABEL[item.item.rawValue])}</SelectItem>
                            )}
                          >
                            <SelectTrigger size="sm" aria-label={t("server.settings.computerGrantLevel", names())}>
                              <SelectValue<ClientComputerGrantLevel>>{() => t(GRANT_LABEL[grant.level])}</SelectValue>
                            </SelectTrigger>
                            <SelectContent mount={props.menuMount} />
                          </Select>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            disabled={props.disabled}
                            aria-label={t("server.settings.computerGrantRemove", names())}
                            onClick={() => changeGrant(grant, null)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </ItemActions>
                      </Item>
                    );
                  }}
                </For>
              </>
            )}
          </Show>
        </ItemGroup>
      </SettingsSection>
    </Show>
  );
}

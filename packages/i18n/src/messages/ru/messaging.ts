import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/messaging";

export const messages = {
  "messaging.help.invalid_token":
    "Slack перестал принимать BrewBot в этом рабочем пространстве. Возможно, приложение было удалено. Подключите рабочее пространство ещё раз.",
  "messaging.help.secret_storage_unavailable":
    "BrewBot не может прочитать сохранённые токены на этом компьютере. Отключите рабочее пространство, затем подключите его заново.",
  "messaging.help.relay_unavailable":
    "BrewBot не может получать события Slack на этом компьютере. Войдите в аккаунт, задайте этому компьютеру имя в настройках сервера и не закрывайте BrewBot.",
  "messaging.help.not_linked":
    "Это рабочее пространство не связано с этим сервером. Выберите «Переподключить», чтобы связать его.",
  "messaging.discordHelp.invalid_token":
    "Discord больше не принимает BrewBot на этом сервере Discord. Возможно, приложение убрали. Подключите сервер Discord заново.",
  "messaging.discordHelp.secret_storage_unavailable":
    "BrewBot не может прочитать сохранённые токены на этом компьютере. Отключите сервер Discord, затем подключите его заново.",
  "messaging.discordHelp.relay_unavailable":
    "BrewBot не может получать события Discord на этом компьютере. Войдите в аккаунт, задайте этому компьютеру имя в настройках сервера и не закрывайте BrewBot.",
  "messaging.discordHelp.not_linked":
    "Этот сервер Discord не связан с этим сервером BrewBot. Выберите «Переподключить», чтобы связать его.",
} as const satisfies PartialTranslation<typeof source>;

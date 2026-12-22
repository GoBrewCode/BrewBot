import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/mcp";

export const messages = {
  "error.mcp.publicAddressUnavailable": "Публичный HTTPS-адрес не готов. Повторите попытку через минуту.",
  "error.mcp.redirectByName": "К этому адресу нельзя обратиться по имени.",
  "error.mcp.redirectNotSignIn": "Этот адрес не относится к входу.",
  "error.mcp.redirectRefused": "Вход отклонён. Вернитесь в BrewBot и попробуйте ещё раз.",
  "error.mcp.redirectNoSignIn": "Этот вход больше не активен. Вернитесь в BrewBot и начните вход заново.",
  "error.mcp.redirectNotWaiting":
    "BrewBot на этом компьютере не ждёт этот вход. Если вы начали его в веб-приложении BrewBot, в приложении на телефоне или на другом компьютере, скопируйте полный адрес этой страницы из адресной строки и вставьте его там в окне входа. Если вы начали его на этом компьютере, вернитесь в BrewBot и начните вход заново.",
  "error.mcp.redirectSignedIn": "BrewBot выполнил вход. Это окно можно закрыть.",
  "error.mcp.redirectNotSaved": "Вход не завершён. Вернитесь в BrewBot, чтобы узнать причину.",
  "error.mcp.signInFileUnreadable": "Файл входа MCP нельзя прочитать.",
  "error.mcp.signInFileTooLarge": "Файл входа MCP слишком велик.",
  "error.mcp.unsupported": "Этот сервер не поддерживает MCP-серверы.",
  "error.mcp.signInOnHost": "Войти в сервер MCP можно только в BrewBot на компьютере-хосте.",
  "error.mcp.signInPageOnServer":
    "Эта страница входа открывается только на сервере. Попросите владельца или администратора сервера выполнить вход.",
  "error.mcp.signInPageOnServerSwitch":
    "Эта страница входа открывается только на сервере. Переключитесь на этот сервер, затем снова выберите «Войти».",
  "error.mcp.signInAppUnsupported": "Этот сервер не поддерживает приложения входа. Обновите BrewBot на хосте.",
  "error.mcp.redirectRelayed": "BrewBot отправил вход на сервер. Это окно можно закрыть.",
  "error.mcp.relayEnded": "Этот вход завершён. Начните его снова.",
  "error.mcp.signInLinkNotReady": "Страница входа ещё не открыта. Повторите попытку через несколько секунд.",
  "error.mcp.relayNoState":
    "Страница входа сервера не защищает свой обратный адрес, поэтому BrewBot не открывает её на этом компьютере.",
  "error.mcp.relayAddressInvalid":
    "Это не тот адрес, которым завершается этот вход. Скопируйте полный адрес из браузера.",
} as const satisfies PartialTranslation<typeof source>;

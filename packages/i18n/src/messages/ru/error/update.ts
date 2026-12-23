import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/update";

export const messages = {
  "error.update.unsupported": "Обновления доступны в установленных версиях для компьютера.",
  "error.update.notReady": "Обновление ещё не готово к установке.",
  "error.update.restartFailed": "BrewBot не удалось перезапуститься для установки обновления.",
  "error.update.downloadStalled": "Скачивание обновления перестало отвечать. Повторите попытку.",
  "error.update.downloadStopped":
    "Загрузка обновления остановилась. Проверьте подключение к интернету и повторите попытку.",
  "error.update.installFailed":
    "Обновление установить не удалось. Выйдите из BrewBot, откройте его снова и попробуйте ещё раз.",
  "error.update.notInstalled": "Последний перезапуск не установил обновление. Перезапустите, чтобы повторить попытку.",
  "error.update.notInstalledAgain":
    "Обновление снова не установилось. Перезапустите, чтобы открыть страницу загрузки, и установите BrewBot оттуда.",
  "error.update.needsAdministrator":
    "BrewBot не смог сам установить обновление, потому что macOS запрашивает пароль администратора для замены BrewBot. Нажмите «Перезапустить» на этом компьютере, затем введите пароль.",
  "error.update.downloadFailed": "Не удалось скачать обновление. Повторите попытку.",
  "error.update.signatureNotConfirmed":
    "BrewBot не удалось проверить обновление. Повторите попытку. Если ошибка повторяется, скачайте BrewBot на github.com/GoBrewCode/BrewBot/releases.",
  "error.update.macSignatureRejected":
    "macOS не удалось проверить подпись обновления. Скачайте BrewBot с сайта github.com/GoBrewCode/BrewBot/releases и установите его вручную.",
  "error.update.checkFailed": "Не удалось проверить наличие обновлений. Повторите попытку.",
  "error.update.checkStalled": "Проверка обновлений зависла. Попробуйте ещё раз.",
  "error.update.checkOffline":
    "Не удалось подключиться к службе обновлений. Проверьте подключение к интернету и повторите попытку.",
  "error.update.checkUnavailable": "Сервис обновлений не ответил. Через несколько минут BrewBot попробует снова сам.",
  "error.update.checkNoRelease":
    "Опубликованных обновлений для этой платформы не найдено. Через несколько минут BrewBot попробует снова сам.",
  "error.update.managedByNix": "Обновления этой копии BrewBot устанавливает Nix. Обновите её через Nix.",
  "error.update.managedByHost":
    "Обновления на этом Mac устанавливает хост. Обновление остаётся готовым до запуска обслуживания хоста.",
  "error.update.siblingSession":
    "Из этого приложения всё ещё работает другой сеанс BrewBot. Сначала закройте BrewBot во всех других учётных записях пользователей macOS, затем установите обновление снова.",
  "error.update.siblingSessionSameAccount":
    "В этой учётной записи пользователя всё ещё работает другой процесс BrewBot. Закройте его и установите обновление снова.",
  "error.update.siblingCheckFailed": "Не удалось проверить другие сеансы BrewBot. Повторите попытку перед установкой.",
  "error.update.readOnlyLocation":
    "BrewBot не может устанавливать обновления из этого места. Закройте BrewBot. В Finder перетащите BrewBot в папку «Программы» (если он уже там, перетащите его наружу и обратно). Затем откройте BrewBot и установите обновление снова.",
  "error.update.appImageMissing":
    "BrewBot не может установить обновление, потому что его файл AppImage был перемещён, переименован или заменён. Закройте BrewBot, затем снова откройте файл AppImage.",
  "error.update.appImageReadOnly":
    "BrewBot не может устанавливать обновления в папку своего файла AppImage. Закройте BrewBot, переместите файл AppImage в папку внутри домашней папки, затем откройте его и снова установите обновление.",
  "error.update.remoteDisabled": "На этом компьютере обновления по команде администраторов сервера отключены.",
  "error.update.restartStarted": "BrewBot уже перезапускается, чтобы установить обновление.",
  "error.update.alreadyRestarting": "BrewBot уже в процессе перезапуска.",
} as const satisfies PartialTranslation<typeof source>;

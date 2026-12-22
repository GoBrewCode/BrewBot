import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/computerUse";

export const messages = {
  "computerUse.permission.screenRecording.title": "Запись экрана",
  "computerUse.permission.screenRecording.description": "Даёт BrewBot возможность видеть окна приложений.",
  "computerUse.permission.screenRecording.stillMissing":
    "Если переключатель уже включён, удалите BrewBot из «Записи экрана и системного аудио» кнопкой − и добавьте его снова. Затем перезапустите BrewBot.",
  "computerUse.permission.screenRecording.pane": "Запись экрана и системного аудио",
  "computerUse.permission.accessibility.title": "Универсальный доступ",
  "computerUse.permission.accessibility.description": "Позволяет BrewBot нажимать и вводить текст.",
  "computerUse.permission.accessibility.stillMissing":
    "Если переключатель уже включён, удалите BrewBot из «Универсального доступа» кнопкой − и добавьте его снова.",
  "computerUse.permission.accessibility.pane": "Универсальный доступ",
  "computerUse.error.check": "BrewBot не удалось проверить управление компьютером.",
  "computerUse.error.openSettings": "BrewBot не смог открыть системные настройки.",
  "computerUse.error.startDriver": "BrewBot не удалось запустить драйвер управления компьютером.",
  "computerUse.checkAgain": "Проверить ещё раз",
  "computerUse.checking": "Проверяем управление компьютером",
  "computerUse.unavailable.title": "Управление компьютером ещё недоступно",
  "computerUse.permissions.title": "Разрешения системы",
  "computerUse.permissions.description": "Разрешения настраиваются в macOS.",
  "computerUse.browserProfileAccess.title": "Использовать профили браузера с активным входом",
  "computerUse.browserProfileAccess.description":
    "Все агенты, которым разрешено управлять этим компьютером, могут через удалённую отладку получить доступ к вашим аккаунтам в Chrome и других поддерживаемых браузерах. При изменении настройки управление компьютером перезапускается.",
  "computerUse.ready.title": "Управление компьютером настроено",
  "computerUse.ready.description":
    "BrewBot видит приложения на этом компьютере и может с ними работать. Эта система не требует дополнительных разрешений.",
  "computerUse.limited.title": "Управление компьютером на этом рабочем столе ограничено",
  "computerUse.openSettingsFailed.title": "Не удалось открыть системные настройки",
  "computerUse.restartRequired.title": "Нужен перезапуск",
  "computerUse.restartRequired.description":
    "macOS по-прежнему блокирует нажатия и ввод текста. Если это повторится после перезапуска, удалите BrewBot из «Универсального доступа» и добавьте его снова.",
  "computerUse.restartRequired.action": "Перезапустить BrewBot",
  "computerUse.compact.title": "Подключить управление компьютером",
  "computerUse.compact.description": "BrewBot сможет видеть приложения на этом компьютере и взаимодействовать с ними.",
  "computerUse.granted": "Выдано",
  "computerUse.opening": "Открываем…",
  "computerUse.manage": "Управлять",
  "computerUse.grant": "Выдать",
  "computerUse.manageLabel": "Управление разрешением: {permission}",
  "computerUse.grantLabel": "Выдать разрешение: {permission}",
  "computerUse.help.title": "Как включить «{permission}»",
  "computerUse.help.enabled": "Разрешение «{permission}» включено",
  "computerUse.help.enableApp": "Включите переключатель рядом с {name}.",
  "computerUse.help.ifMissing": "Если приложения нет в списке, перетащите его туда.",
  "computerUse.help.select": "Нажмите {shortcut}, чтобы выбрать область.",
  "computerUse.help.reopen": "Если macOS попросит, закройте и снова откройте {name}.",
  "computerUse.help.dragLabel": "Перетащите {name} в системные настройки или нажмите, чтобы показать его в Finder",
  "computerUse.help.showInFinder": "Показать в Finder",
  "computerUse.help.revealFailed": "Приложение не удалось показать в Finder.",
  "computerUse.help.dragFailed": "Приложение не удалось перетащить.",
  "computerUse.highlight.working": "BrewBot работает в окне «{title}»",
} as const satisfies PartialTranslation<typeof source>;

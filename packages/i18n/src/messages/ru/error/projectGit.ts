import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Эта папка не является репозиторием git.",
  "error.projectGit.noFolder": "Эту папку нельзя использовать как папку проекта. Выберите другую.",
  "error.projectGit.branchMissing": "Основная ветка не найдена в этом репозитории.",
  "error.projectGit.worktreeFailed": "BrewBot не смог создать рабочее дерево задачи.",
  "error.projectGit.dirty": "В задаче есть незафиксированные изменения. Сначала зафиксируйте или отмените их.",
  "error.projectGit.staleApproval": "Задача изменилась после одобрения. Проверьте её снова.",
  "error.projectGit.conflict": "Задача конфликтует с последней основной веткой.",
  "error.projectGit.testFailed": "Тесты не прошли на объединённом результате. Ничего не отправлено.",
  "error.projectGit.pushDenied": "Удалённый репозиторий отклонил отправку. Проверьте доступ к git.",
  "error.projectGit.network": "Не удалось подключиться к удалённому репозиторию git. Проверьте сетевое подключение.",
  "error.projectGit.protectedBranch": "Удалённый репозиторий защищает основную ветку от этой отправки.",
  "error.projectGit.timeout": "Шаг git выполнялся слишком долго и был остановлен.",
  "error.projectGit.failed": "Шаг git завершился с ошибкой.",
  "error.projectGit.mainCheckedOut":
    "Основная ветка выбрана в другой папке или рабочем дереве, поэтому BrewBot не может обновить её здесь.",
  "error.projectGit.invalidName": "Это имя ветки или папки не разрешено.",
  "error.projectGit.unmerged": "В задаче есть коммиты, которых ещё нет в основной ветке.",
  "error.projectGit.nothingToLand": "В задаче нет коммитов для слияния в основную ветку.",
  "error.projectGit.rootDirty":
    "В основной папке есть изменения или незавершённое слияние, поэтому BrewBot её не обновил. Приведите её в порядок и повторите попытку.",
  "error.projectGit.headMoved": "Задача больше не находится в своей ветке. Проверьте задачу ещё раз.",
  "error.projectGit.worktreeLink":
    "Папка задачи не связана со своим репозиторием, поэтому BrewBot не выполнял в ней git.",
  "error.projectGit.mergeInProgress":
    "В задаче не завершено слияние основной ветки. Сначала разрешите конфликты и сделайте коммит.",
  "error.projectGit.conflictMarkers":
    "В некоторых файлах с конфликтами всё ещё есть маркеры конфликта. Разрешите их и сделайте коммит снова.",
  "error.projectGit.testUnconfined":
    "Слияние не может запустить тестовую команду проекта на этом компьютере, потому что тест здесь нельзя изолировать. Ничего не слито и не отправлено.",
  "error.projectGit.gitTooOld":
    "Эта версия git не может безопасно слить основную ветку, потому что в этом репозитории используются фильтры или драйверы слияния git. Установите более новый git и повторите попытку.",
  "error.projectGit.remoteAmbiguous":
    "В этом репозитории несколько удалённых репозиториев, и ни один не выбран для основной ветки. Сначала выберите один.",
} as const satisfies PartialTranslation<typeof source>;

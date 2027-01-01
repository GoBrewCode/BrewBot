import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Ten folder nie jest repozytorium Gita.",
  "error.projectGit.noFolder": "Ten folder nie może być użyty jako folder projektu. Wybierz inny.",
  "error.projectGit.branchMissing": "Nie znaleziono gałęzi głównej w tym repozytorium.",
  "error.projectGit.worktreeFailed": "BrewBot nie mógł utworzyć drzewa roboczego zadania.",
  "error.projectGit.dirty": "Zadanie ma niezatwierdzone zmiany. Najpierw je zatwierdź lub odrzuć.",
  "error.projectGit.staleApproval": "Zadanie zmieniło się po zatwierdzeniu. Sprawdź je ponownie.",
  "error.projectGit.conflict": "Zadanie koliduje z najnowszą gałęzią główną.",
  "error.projectGit.testFailed": "Testy nie przeszły na scalonym wyniku. Nic nie zostało wypchnięte.",
  "error.projectGit.pushDenied": "Zdalne repozytorium odrzuciło wypchnięcie. Sprawdź dostęp do Gita.",
  "error.projectGit.network": "Nie można połączyć się ze zdalnym repozytorium Gita. Sprawdź połączenie z siecią.",
  "error.projectGit.protectedBranch": "Zdalne repozytorium chroni gałąź główną przed tym wypchnięciem.",
  "error.projectGit.timeout": "Krok Gita trwał zbyt długo i został zatrzymany.",
  "error.projectGit.failed": "Krok Gita się nie powiódł.",
  "error.projectGit.mainCheckedOut":
    "Gałąź główna jest wyewidencjonowana w innym folderze lub drzewie roboczym, więc BrewBot nie może jej tu zaktualizować.",
  "error.projectGit.invalidName": "Ta nazwa gałęzi lub folderu jest niedozwolona.",
  "error.projectGit.unmerged": "Zadanie ma zatwierdzenia, których nie ma jeszcze w gałęzi głównej.",
  "error.projectGit.nothingToLand": "Zadanie nie ma zatwierdzeń do scalenia z gałęzią główną.",
  "error.projectGit.rootDirty":
    "Folder główny ma zmiany albo nieukończone scalenie, więc BrewBot go nie zaktualizował. Uporządkuj go i spróbuj ponownie.",
  "error.projectGit.headMoved": "Zadanie nie jest już na własnej gałęzi. Sprawdź zadanie ponownie.",
  "error.projectGit.worktreeLink":
    "Folder zadania nie jest powiązany z własnym repozytorium, więc BrewBot nie uruchomił w nim Gita.",
  "error.projectGit.mergeInProgress":
    "Zadanie ma nieukończone scalenie gałęzi głównej. Najpierw rozwiąż konflikty i zatwierdź.",
  "error.projectGit.conflictMarkers":
    "Niektóre pliki z konfliktami nadal zawierają znaczniki konfliktu. Rozwiąż je i zatwierdź ponownie.",
  "error.projectGit.testUnconfined":
    "Scalanie nie może uruchomić polecenia testowego projektu na tym komputerze, bo tu nie da się odizolować testu. Nic nie zostało scalone ani wysłane.",
  "error.projectGit.gitTooOld":
    "Ta wersja Gita nie może bezpiecznie scalić gałęzi głównej, bo to repozytorium używa filtrów lub sterowników scalania Gita. Zainstaluj nowszego Gita i spróbuj ponownie.",
  "error.projectGit.remoteAmbiguous":
    "To repozytorium ma więcej niż jedno zdalne repozytorium i żadne nie jest wybrane dla gałęzi głównej. Najpierw wybierz jedno.",
} as const satisfies PartialTranslation<typeof source>;

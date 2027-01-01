import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Questa cartella non è un repository git.",
  "error.projectGit.noFolder": "Questa cartella non può essere usata come cartella di progetto. Scegline un'altra.",
  "error.projectGit.branchMissing": "Il branch principale non è stato trovato in questo repository.",
  "error.projectGit.worktreeFailed": "BrewBot non è riuscito a creare il worktree dell'attività.",
  "error.projectGit.dirty": "L'attività ha modifiche non committate. Committale o scartale prima.",
  "error.projectGit.staleApproval": "L'attività è cambiata dopo l'approvazione. Ricontrollala.",
  "error.projectGit.conflict": "L'attività è in conflitto con l'ultimo branch principale.",
  "error.projectGit.testFailed": "I test sono falliti sul risultato unito. Non è stato inviato nulla.",
  "error.projectGit.pushDenied": "Il remote ha rifiutato il push. Controlla il tuo accesso a git.",
  "error.projectGit.network": "Impossibile raggiungere il remote git. Controlla la connessione di rete.",
  "error.projectGit.protectedBranch": "Il remote protegge il branch principale da questo push.",
  "error.projectGit.timeout": "Un passaggio di git ha impiegato troppo tempo ed è stato fermato.",
  "error.projectGit.failed": "Un passaggio di git non è riuscito.",
  "error.projectGit.mainCheckedOut":
    "Il branch principale è estratto in un'altra cartella o worktree, quindi BrewBot non può aggiornarlo qui.",
  "error.projectGit.invalidName": "Questo nome di branch o cartella non è consentito.",
  "error.projectGit.unmerged": "L'attività ha commit che non sono ancora nel branch principale.",
  "error.projectGit.nothingToLand": "L'attività non ha commit da unire nel branch principale.",
  "error.projectGit.rootDirty":
    "La cartella principale ha modifiche o un'unione incompleta, quindi BrewBot non l'ha aggiornata. Ripulisci e riprova.",
  "error.projectGit.headMoved": "L'attività non è più sul proprio branch. Ricontrollala.",
  "error.projectGit.worktreeLink":
    "La cartella dell'attività non è collegata al proprio repository, quindi BrewBot non ha eseguito git lì.",
  "error.projectGit.mergeInProgress":
    "L'attività ha un'unione del branch principale non completata. Risolvi i conflitti e committa prima.",
  "error.projectGit.conflictMarkers":
    "Alcuni file in conflitto contengono ancora i marcatori di conflitto. Risolvili, poi fai di nuovo il commit.",
  "error.projectGit.testUnconfined":
    "L'integrazione non può eseguire il comando di test del progetto su questo computer, perché qui il test non può essere isolato. Non è stato unito né inviato nulla.",
  "error.projectGit.gitTooOld":
    "Questa versione di git non può unire il branch principale in sicurezza, perché questo repository usa filtri o merge driver di git. Installa una versione più recente di git e riprova.",
  "error.projectGit.remoteAmbiguous":
    "Questo repository ha più di un remote e nessuno è scelto per il branch principale. Sceglierne uno prima.",
} as const satisfies PartialTranslation<typeof source>;

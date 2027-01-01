import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Deze map is geen git-repository.",
  "error.projectGit.noFolder": "Deze map kan niet als projectmap worden gebruikt. Kies een andere map.",
  "error.projectGit.branchMissing": "De hoofdbranch is niet gevonden in deze repository.",
  "error.projectGit.worktreeFailed": "BrewBot kon de worktree van de taak niet maken.",
  "error.projectGit.dirty": "De taak heeft niet-gecommitte wijzigingen. Commit of verwijder ze eerst.",
  "error.projectGit.staleApproval": "De taak is veranderd nadat hij was goedgekeurd. Bekijk hem opnieuw.",
  "error.projectGit.conflict": "De taak conflicteert met de nieuwste hoofdbranch.",
  "error.projectGit.testFailed": "De tests zijn mislukt op het samengevoegde resultaat. Er is niets gepusht.",
  "error.projectGit.pushDenied": "De remote heeft de push geweigerd. Controleer je git-toegang.",
  "error.projectGit.network": "Kan de git-remote niet bereiken. Controleer je netwerkverbinding.",
  "error.projectGit.protectedBranch": "De remote beschermt de hoofdbranch tegen deze push.",
  "error.projectGit.timeout": "Een git-stap duurde te lang en is gestopt.",
  "error.projectGit.failed": "Een git-stap is mislukt.",
  "error.projectGit.mainCheckedOut":
    "De hoofdbranch is uitgecheckt in een andere map of worktree, daarom kan BrewBot die hier niet bijwerken.",
  "error.projectGit.invalidName": "Deze branch- of mapnaam is niet toegestaan.",
  "error.projectGit.unmerged": "De taak heeft commits die nog niet in de hoofdbranch staan.",
  "error.projectGit.nothingToLand": "De taak heeft geen commits om in de hoofdbranch samen te voegen.",
  "error.projectGit.rootDirty":
    "De hoofdmap heeft wijzigingen of een onafgemaakte samenvoeging, daarom heeft BrewBot hem niet bijgewerkt. Ruim op en probeer opnieuw.",
  "error.projectGit.headMoved": "De taak staat niet meer op de eigen branch. Bekijk de taak opnieuw.",
  "error.projectGit.worktreeLink":
    "De map van de taak is niet gekoppeld aan de eigen repository, daarom heeft BrewBot daar geen git uitgevoerd.",
  "error.projectGit.mergeInProgress":
    "De taak heeft een onafgemaakte samenvoeging van de hoofdbranch. Los de conflicten op en commit eerst.",
  "error.projectGit.conflictMarkers":
    "Sommige bestanden met conflicten bevatten nog conflictmarkeringen. Los ze op en commit opnieuw.",
  "error.projectGit.testUnconfined":
    "Samenvoegen kan het testcommando van het project op deze computer niet uitvoeren, omdat de test hier niet afgeschermd kan worden. Er is niets samengevoegd of gepusht.",
  "error.projectGit.gitTooOld":
    "Deze git-versie kan de hoofdbranch niet veilig samenvoegen, omdat deze repository git-filters of merge-drivers gebruikt. Installeer een nieuwere git en probeer het opnieuw.",
  "error.projectGit.remoteAmbiguous":
    "Deze repository heeft meer dan één remote en er is er geen gekozen voor de hoofdbranch. Kies er eerst één.",
} as const satisfies PartialTranslation<typeof source>;

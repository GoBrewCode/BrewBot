import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Esta carpeta no es un repositorio de git.",
  "error.projectGit.noFolder": "Esta carpeta no se puede usar como carpeta de proyecto. Elige otra.",
  "error.projectGit.branchMissing": "No se encontró la rama principal en este repositorio.",
  "error.projectGit.worktreeFailed": "BrewBot no pudo crear el worktree de la tarea.",
  "error.projectGit.dirty": "La tarea tiene cambios sin confirmar. Confírmalos o descártalos primero.",
  "error.projectGit.staleApproval": "La tarea cambió después de aprobarse. Revísala de nuevo.",
  "error.projectGit.conflict": "La tarea entra en conflicto con la rama principal más reciente.",
  "error.projectGit.testFailed": "Las pruebas fallaron con el resultado fusionado. No se envió nada.",
  "error.projectGit.pushDenied": "El remoto rechazó el envío. Revisa tu acceso a git.",
  "error.projectGit.network": "No se pudo conectar con el remoto de git. Revisa tu conexión de red.",
  "error.projectGit.protectedBranch": "El remoto protege la rama principal contra este envío.",
  "error.projectGit.timeout": "Un paso de git tardó demasiado y se detuvo.",
  "error.projectGit.failed": "Falló un paso de git.",
  "error.projectGit.mainCheckedOut":
    "La rama principal está desprotegida en otra carpeta o worktree, así que BrewBot no puede actualizarla aquí.",
  "error.projectGit.invalidName": "Este nombre de rama o carpeta no está permitido.",
  "error.projectGit.unmerged": "La tarea tiene confirmaciones que todavía no están en la rama principal.",
  "error.projectGit.nothingToLand": "La tarea no tiene confirmaciones para fusionar en la rama principal.",
  "error.projectGit.rootDirty":
    "La carpeta principal tiene cambios o una fusión sin terminar, así que BrewBot no la actualizó. Límpiala e inténtalo de nuevo.",
  "error.projectGit.headMoved": "La tarea ya no está en su propia rama. Revísala de nuevo.",
  "error.projectGit.worktreeLink":
    "La carpeta de la tarea no está vinculada a su propio repositorio, así que BrewBot no ejecutó git allí.",
  "error.projectGit.mergeInProgress":
    "La tarea tiene una fusión inacabada de la rama principal. Resuelve los conflictos y confirma primero.",
  "error.projectGit.conflictMarkers":
    "Algunos archivos en conflicto todavía tienen marcas de conflicto. Resuélvelos y vuelve a confirmar.",
  "error.projectGit.testUnconfined":
    "Al integrar no se puede ejecutar el comando de prueba del proyecto en este equipo, porque aquí la prueba no se puede aislar. No se fusionó ni se subió nada.",
  "error.projectGit.gitTooOld":
    "Esta versión de git no puede fusionar la rama principal de forma segura, porque este repositorio usa filtros o controladores de fusión de git. Instala una versión más nueva de git e inténtalo de nuevo.",
  "error.projectGit.remoteAmbiguous":
    "Este repositorio tiene más de un remoto y no hay ninguno elegido para la rama principal. Elige uno primero.",
} as const satisfies PartialTranslation<typeof source>;

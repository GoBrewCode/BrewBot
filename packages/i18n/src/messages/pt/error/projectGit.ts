import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Esta pasta não é um repositório git.",
  "error.projectGit.noFolder": "Esta pasta não pode ser usada como pasta de projeto. Escolha outra.",
  "error.projectGit.branchMissing": "O branch principal não foi encontrado neste repositório.",
  "error.projectGit.worktreeFailed": "O BrewBot não conseguiu criar o worktree da tarefa.",
  "error.projectGit.dirty": "A tarefa tem alterações sem commit. Faça o commit ou descarte-as primeiro.",
  "error.projectGit.staleApproval": "A tarefa mudou depois de aprovada. Revise-a novamente.",
  "error.projectGit.conflict": "A tarefa entra em conflito com o branch principal mais recente.",
  "error.projectGit.testFailed": "Os testes falharam no resultado mesclado. Nada foi enviado.",
  "error.projectGit.pushDenied": "O remoto recusou o push. Verifique seu acesso ao git.",
  "error.projectGit.network": "Não foi possível acessar o remoto do git. Verifique sua conexão de rede.",
  "error.projectGit.protectedBranch": "O remoto protege o branch principal contra este push.",
  "error.projectGit.timeout": "Uma etapa do git demorou demais e foi interrompida.",
  "error.projectGit.failed": "Uma etapa do git falhou.",
  "error.projectGit.mainCheckedOut":
    "O branch principal está em checkout em outra pasta ou worktree, então o BrewBot não pode atualizá-lo aqui.",
  "error.projectGit.invalidName": "Este nome de branch ou pasta não é permitido.",
  "error.projectGit.unmerged": "A tarefa tem commits que ainda não estão no branch principal.",
  "error.projectGit.nothingToLand": "A tarefa não tem commits para mesclar no branch principal.",
  "error.projectGit.rootDirty":
    "A pasta principal tem alterações ou uma mesclagem inacabada, então o BrewBot não a atualizou. Limpe-a e tente novamente.",
  "error.projectGit.headMoved": "A tarefa não está mais no próprio branch. Revise a tarefa novamente.",
  "error.projectGit.worktreeLink":
    "A pasta da tarefa não está vinculada ao próprio repositório, então o BrewBot não executou o git nela.",
  "error.projectGit.mergeInProgress":
    "A tarefa tem uma mesclagem do branch principal não concluída. Resolva os conflitos e faça o commit primeiro.",
  "error.projectGit.conflictMarkers":
    "Alguns arquivos em conflito ainda têm marcadores de conflito. Resolva-os e faça o commit novamente.",
  "error.projectGit.testUnconfined":
    "A integração não consegue executar o comando de teste do projeto neste computador, porque o teste não pode ser isolado aqui. Nada foi mesclado nem enviado.",
  "error.projectGit.gitTooOld":
    "Esta versão do git não consegue mesclar o branch principal com segurança, porque este repositório usa filtros ou drivers de mesclagem do git. Instale uma versão mais nova do git e tente novamente.",
  "error.projectGit.remoteAmbiguous":
    "Este repositório tem mais de um remoto e nenhum foi escolhido para o branch principal. Escolha um antes.",
} as const satisfies PartialTranslation<typeof source>;

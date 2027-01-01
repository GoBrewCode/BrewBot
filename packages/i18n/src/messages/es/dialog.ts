import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/dialog";

export const messages = {
  "dialog.chooseSiteDirectory": "Elige una carpeta de sitio estático",
  "dialog.chooseComputerFolder": "Elige una carpeta para compartir",
  "dialog.chooseAgentFolder": "Elige una carpeta para {agent}",
  "dialog.chooseOpenFactoryFolder": "Elige una carpeta de proyecto para la comprobación de OpenFactory",
  "dialog.chooseProjectFolder": "Elige una carpeta de proyecto",
  "dialog.chooseChannelFolder": "Elige una carpeta para {channel}",
  "dialog.chooseAgentExclusion": "Elige una carpeta que {agent} no debe cambiar",
  "dialog.chooseSkill": "Elige una carpeta de habilidad o un ZIP",
  "dialog.filter.skillPackages": "Paquetes de habilidades",
  "dialog.filter.images": "Imágenes",
  "dialog.filter.supportedFiles": "Archivos compatibles",
  "dialog.filter.attachment": "Archivo adjunto",
  "dialog.filter.zipArchive": "Archivo ZIP",
  "dialog.filter.jsonDocument": "Documento JSON",
  "dialog.chooseAgentExport": "Elige una exportación de agente",
  "dialog.filter.agentExports": "Exportaciones de agentes",
  "dialog.saveExportSkill": "Guardar la habilidad de exportación",
  "dialog.saveTransfer": "Guardar el archivo de transferencia",
  "dialog.chooseTransfer": "Elegir un archivo de transferencia",
  "dialog.filter.transfer": "Archivos de transferencia de BrewBot",
  "dialog.saveWorkflow": "Guardar el archivo del flujo de trabajo",
  "dialog.filter.workflow": "Archivos de flujo de trabajo de BrewBot",
  "dialog.chooseExternalLinkApp": "Elige un navegador",
  "dialog.filter.applications": "Aplicaciones",
} as const satisfies PartialTranslation<typeof source>;

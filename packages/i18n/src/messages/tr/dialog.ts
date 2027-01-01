import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/dialog";

export const messages = {
  "dialog.chooseSiteDirectory": "Statik sitenin bulunduğu dizini seçin",
  "dialog.chooseComputerFolder": "Paylaşılacak klasörü seçin",
  "dialog.chooseAgentFolder": "{agent} için bir klasör seçin",
  "dialog.chooseOpenFactoryFolder": "OpenFactory denetimi için bir proje klasörü seç",
  "dialog.chooseProjectFolder": "Bir proje klasörü seçin",
  "dialog.chooseChannelFolder": "{channel} için bir klasör seçin",
  "dialog.chooseAgentExclusion": "{agent} adlı ajanın değiştirmemesi gereken klasörü seç",
  "dialog.chooseSkill": "Beceri klasörü ya da ZIP seçin",
  "dialog.filter.skillPackages": "Beceri paketleri",
  "dialog.filter.images": "Resimler",
  "dialog.filter.supportedFiles": "Desteklenen dosya türleri",
  "dialog.filter.attachment": "Ek",
  "dialog.filter.zipArchive": "ZIP arşivi",
  "dialog.filter.jsonDocument": "JSON dokümanı",
  "dialog.chooseAgentExport": "Dışa aktarılmış bir ajan seçin",
  "dialog.filter.agentExports": "Dışa aktarılan ajanlar",
  "dialog.saveExportSkill": "Dışa aktarma becerisini kaydedin",
  "dialog.saveTransfer": "Aktarım dosyasını kaydet",
  "dialog.chooseTransfer": "Bir aktarım dosyası seçin",
  "dialog.filter.transfer": "BrewBot aktarım dosyaları",
  "dialog.saveWorkflow": "İş akışı dosyasını kaydet",
  "dialog.filter.workflow": "BrewBot iş akışı dosyaları",
  "dialog.chooseExternalLinkApp": "Tarayıcı seçin",
  "dialog.filter.applications": "Uygulamalar",
} as const satisfies PartialTranslation<typeof source>;

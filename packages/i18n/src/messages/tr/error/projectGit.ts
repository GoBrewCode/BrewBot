import type { PartialTranslation } from "../../../message";
import type { messages as source } from "../../en/error/projectGit";

export const messages = {
  "error.projectGit.notGit": "Bu klasör bir git deposu değil.",
  "error.projectGit.noFolder": "Bu klasör proje klasörü olarak kullanılamaz. Başka bir klasör seçin.",
  "error.projectGit.branchMissing": "Bu depoda ana dal bulunamadı.",
  "error.projectGit.worktreeFailed": "BrewBot görev worktree'sini oluşturamadı.",
  "error.projectGit.dirty": "Görevde commit edilmemiş değişiklikler var. Önce bunları commit edin veya atın.",
  "error.projectGit.staleApproval": "Görev onaylandıktan sonra değişti. Yeniden inceleyin.",
  "error.projectGit.conflict": "Görev, en son ana dal ile çakışıyor.",
  "error.projectGit.testFailed": "Birleştirilmiş sonuçta testler başarısız oldu. Hiçbir şey gönderilmedi.",
  "error.projectGit.pushDenied": "Uzak depo gönderimi reddetti. Git erişiminizi kontrol edin.",
  "error.projectGit.network": "Git uzak deposuna ulaşılamadı. Ağ bağlantınızı kontrol edin.",
  "error.projectGit.protectedBranch": "Uzak depo, bu gönderimden ana dalı koruyor.",
  "error.projectGit.timeout": "Bir git adımı çok uzun sürdü ve durduruldu.",
  "error.projectGit.failed": "Bir git adımı başarısız oldu.",
  "error.projectGit.mainCheckedOut":
    "Ana dal başka bir klasörde veya worktree'de açık, bu yüzden BrewBot onu burada güncelleyemiyor.",
  "error.projectGit.invalidName": "Bu dal veya klasör adına izin verilmiyor.",
  "error.projectGit.unmerged": "Görevde henüz ana dalda olmayan commit'ler var.",
  "error.projectGit.nothingToLand": "Görevin ana dala birleştirilecek commit'i yok.",
  "error.projectGit.rootDirty":
    "Ana klasörde değişiklikler veya tamamlanmamış bir birleştirme var, bu yüzden BrewBot onu güncellemedi. Temizleyip yeniden deneyin.",
  "error.projectGit.headMoved": "Görev artık kendi dalında değil. Görevi yeniden inceleyin.",
  "error.projectGit.worktreeLink":
    "Görev klasörü kendi deposuna bağlı değil, bu yüzden BrewBot orada git çalıştırmadı.",
  "error.projectGit.mergeInProgress":
    "Görevde ana dalın tamamlanmamış bir birleştirmesi var. Önce çakışmaları çözüp commit edin.",
  "error.projectGit.conflictMarkers":
    "Çakışan dosyaların bazılarında hâlâ çakışma işaretleri var. Bunları çözüp yeniden commit edin.",
  "error.projectGit.testUnconfined":
    "Bu bilgisayarda test kısıtlanamadığı için birleştirme projenin test komutunu çalıştıramaz. Hiçbir şey birleştirilmedi veya gönderilmedi.",
  "error.projectGit.gitTooOld":
    "Bu depo git filtreleri veya birleştirme sürücüleri kullandığı için bu git sürümü ana dalı güvenli biçimde birleştiremiyor. Daha yeni bir git kurup yeniden deneyin.",
  "error.projectGit.remoteAmbiguous":
    "Bu depoda birden fazla uzak depo var ve ana dal için hiçbiri seçilmemiş. Önce birini seçin.",
} as const satisfies PartialTranslation<typeof source>;

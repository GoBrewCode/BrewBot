import type { PartialTranslation } from "../../message";
import type { messages as source } from "../en/startup";

export const messages = {
  "startup.failedTitle": "BrewBot açılamadı",
  "startup.failedBody":
    "{message}\n\nYerel verilerinize dokunulmadı, silinmedi ya da üzerine yazılmadı. Kurtarma adımları için sorun giderme rehberine göz atın.",
  "startup.damagedDataBody":
    "Bu bilgisayardaki BrewBot verileri hasarlı ve BrewBot bu verileri açamıyor. Yerel verileriniz sıfırlanmadı veya üzerine yazılmadı.\n\nOpenBot veri klasörünü silmeyin. Yeniden denemeden önce klasörün bir kopyasını alın. BrewBot birkaç denemeden sonra da açılmazsa bir kurtarma penceresi gösterir. Orada tanılamayı dışa aktarabilir ve dosyayı raporunuzla gönderebilirsiniz.",
  "startup.archiveChangedTitle": "BrewBot dosyaları değiştirildi",
  "startup.archiveChangedBody":
    "Başka bir program BrewBot’un app.asar dosyasını değiştirdi. BrewBot şu an çalışıyor, ancak kapattıktan sonra açılmayacak.\n\nOnarmak için BrewBot’u yeniden yükleyin. Yerel verileriniz korunur.",
  "startup.archiveChangedDownload": "BrewBot’u indir",
  "startup.filesDamagedBody":
    "Bazı BrewBot dosyaları hasarlı veya eksik.\n\nOnarmak için BrewBot’u yeniden yükleyin. Yerel verileriniz korunur.",
  "startup.newerDataUpdatingTitle": "BrewBot güncelleniyor",
  "startup.newerDataUpdatingBody":
    "BrewBot’un daha yeni bir sürümü verilerinizi kaydetti. BrewBot en son sürümü yüklüyor ve ardından yeniden açılacak.\n\nYerel verileriniz sıfırlanmadı veya üzerine yazılmadı.",
  "startup.newerDataTitle": "En son BrewBot’u yükleyin",
  "startup.newerDataBody":
    "BrewBot’un daha yeni bir sürümü verilerinizi kaydetti ve bu sürüm ({version}) onları açamıyor. Verilerinizi açmak için en son sürümü yükleyin.\n\nYerel verileriniz sıfırlanmadı veya üzerine yazılmadı.",
  "startup.newerDataDownload": "BrewBot’u indir",
  "startup.newerDataGuide": "Kılavuzu aç",
  "startup.newerDataQuit": "Çık",
  "startup.newerDataLoopTitle": "En son BrewBot açılmadı",
  "startup.newerDataLoopBody":
    "BrewBot’un daha yeni bir sürümü verilerinizi kaydetti ve bu sürüm ({version}) onları açamıyor. BrewBot {loopVersion} art arda birkaç kez açılmadan durdu, bu yüzden yeniden yüklenmiyor.\n\n{loopVersion} sürümünden daha yeni bir sürüm çıktığında onu yükleyin. Yardım almak için kılavuzu açın.\n\nYerel verileriniz sıfırlanmadı veya üzerine yazılmadı.",
  "startup.newerDataReleases": "Sürümleri göster",
  "startup.windowBlockedTitle": "BrewBot penceresini açamadı",
  "startup.windowBlockedBody":
    "Bu bilgisayardaki güvenlik yazılımı muhtemelen BrewBot penceresini durdurdu. BrewBot'un en son sürümünü yükleyin, ardından yeniden başlatın. BrewBot yine açılmazsa, güvenlik yazılımınızda BrewBot.exe dosyasını güvenilir uygulama olarak ekleyin. Windows Güvenliği'ndeki Akıllı Uygulama Denetimi'nde bunun için bir ayar yoktur.\n\nYerel verileriniz sıfırlanmadı veya üzerine yazılmadı.",
  "startup.windowBlockedUpdatingBody":
    "Bu bilgisayardaki güvenlik yazılımı muhtemelen BrewBot penceresini durdurdu. BrewBot en son sürümü yüklüyor ve ardından yeniden açılacak.\n\nYerel verileriniz sıfırlanmadı veya üzerine yazılmadı.",
  "startup.recoveryWindowTitle": "BrewBot kurtarma",
  "startup.recoveryTitle": "BrewBot açılmadı",
  "startup.recoveryBody": {
    one: "BrewBot {version}, açılmadan önce art arda {count} kez durdu. Yerel verileriniz sıfırlanmadı veya üzerine yazılmadı.",
    other:
      "BrewBot {version}, açılmadan önce art arda {count} kez durdu. Yerel verileriniz sıfırlanmadı veya üzerine yazılmadı.",
  },
  "startup.recoveryHint":
    "Yeniden deneyin veya açılan son sürümü yükleyin. Yardım almak için tanılamayı dışa aktarın ve dosyayı raporunuzla gönderin.",
  "startup.recoveryHintLatest":
    "BrewBot verilerinizi açabilen daha eski bir sürüm bulamadı. Yeniden deneyin veya en son sürümü yükleyin. Yardım almak için tanılamayı dışa aktarın ve dosyayı raporunuzla gönderin.",
  "startup.recoveryHintDamagedData":
    "Bu bilgisayardaki BrewBot verileri hasarlı. BrewBot'un başka bir sürümü de bu verileri açamaz. Veri klasörünü silmeyin: açın ve bir kopyasını alın. Ardından tanılamayı dışa aktarın ve dosyayı raporunuzla gönderin.",
  "startup.recoveryRetry": "Yeniden dene",
  "startup.recoveryPreviousVersion": "Önceki sürümü indir",
  "startup.recoveryLatestVersion": "En son sürümü indir",
  "startup.recoveryExportDiagnostics": "Tanılamayı dışa aktar",
  "startup.recoveryOpenDataFolder": "Veri klasörünü aç",
  "startup.recoveryQuit": "Çık",
  "startup.recoveryDiagnosticsSaved": "Tanılama dosyası kaydedildi.",
  "startup.recoveryActionFailed": "BrewBot bu işlemi yapamadı.",
  "startup.databaseCheckTitle": "Veritabanı denetleniyor",
  "startup.databaseCheckBody":
    "BrewBot açılmadan önce verilerinizi denetliyor. Büyük bir veritabanında bu birkaç dakika sürebilir.",
} as const satisfies PartialTranslation<typeof source>;

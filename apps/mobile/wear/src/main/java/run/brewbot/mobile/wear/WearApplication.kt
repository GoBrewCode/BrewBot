package run.brewbot.mobile.wear

import android.app.Application
import run.brewbot.mobile.wear.core.WatchAvatarFiles
import run.brewbot.mobile.wear.core.WatchKeychain
import run.brewbot.mobile.wear.core.WearHaptics
import run.brewbot.mobile.wear.data.WearPreferences
import run.brewbot.mobile.wear.surface.WearSurfaces

class WearApplication : Application() {
  override fun onCreate() {
    super.onCreate()
    WearPreferences.install(this)
    WatchKeychain.install(this)
    WatchAvatarFiles.install(this)
    WearHaptics.install(this)
    WearSurfaces.install(this)
  }
}

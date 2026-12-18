package expo.modules.cuankusystem

import android.app.ActivityManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Pengaturan HP yang menentukan apakah backup malam bisa berjalan saat aplikasi tertutup (pemilik 30/11/2026, Log Q-420).
 *
 * Fungsi untuk JS:
 * - backgroundStatus(): keadaan baterai, "Batasi aktivitas latar", Penghemat Data, dan merek HP
 * - requestBatteryUnrestricted(): dialog izin Android "Izinkan aplikasi selalu berjalan di latar belakang?"
 * - openAutostartSettings(): halaman "Mulai otomatis" milik merek HP (Xiaomi, OPPO/realme, vivo, Huawei/Honor); merek lain
 *   atau halaman yang tidak ada → halaman info aplikasi
 * - openDataSaverSettings(): pengecualian Penghemat Data untuk Cuanku ("Data tidak dibatasi")
 * Fungsi pembuka halaman mengembalikan nama halaman yang terbuka ("autostart", "baterai", "data", "aplikasi"), atau null bila
 * tidak ada yang bisa dibuka.
 *
 * Status "Mulai otomatis" tidak bisa dibaca: Android tidak menyediakan cara resmi, dan cara tidak resmi milik tiap merek
 * mudah rusak saat sistemnya diperbarui. Buktinya diambil dari waktu backup malam terakhir (src/domain/backup-malam.ts).
 */
class CuankuSystemModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** Halaman pengaturan dibuka dari halaman aplikasi bila ada (kembali ke Cuanku dengan tombol Kembali), selain itu tugas baru. */
  private fun tryStart(intent: Intent): Boolean {
    val activity = appContext.currentActivity
    return try {
      if (activity != null) {
        activity.startActivity(intent)
      } else {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    } catch (_: ActivityNotFoundException) {
      false
    } catch (_: SecurityException) {
      // Beberapa halaman merek HP hanya boleh dibuka aplikasi sistem; dicoba halaman berikutnya
      false
    }
  }

  private fun appDetailsIntent() =
    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))

  /** Halaman "Mulai otomatis" bawaan tiap merek (nama kelas dari aplikasi keamanan/pengelola HP masing-masing). */
  private val autostartPages = listOf(
    ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"),
    ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"),
    ComponentName("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"),
    ComponentName("com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"),
    ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
    ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"),
    ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
    ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"),
    ComponentName("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
  )

  override fun definition() = ModuleDefinition {
    Name("CuankuSystem")

    Function("backgroundStatus") {
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val connectivity = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      mapOf(
        "isBatteryUnrestricted" to power.isIgnoringBatteryOptimizations(context.packageName),
        // "Batasi aktivitas latar" baru ada sejak Android 9
        "isBackgroundRestricted" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && activityManager.isBackgroundRestricted),
        // Penghemat Data menyala dan Cuanku tidak dikecualikan → data seluler di latar belakang ditahan
        "isDataSaverBlocking" to (connectivity.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED),
        "manufacturer" to Build.MANUFACTURER,
      )
    }

    // Izin ini sengaja diminta untuk fungsi inti (backup malam); lihat catatan Play Store di AndroidManifest.xml modul ini
    Function("requestBatteryUnrestricted") {
      val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))
      when {
        tryStart(direct) -> "baterai"
        tryStart(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) -> "baterai"
        tryStart(appDetailsIntent()) -> "aplikasi"
        else -> null
      }
    }

    Function("openAutostartSettings") {
      val opened = autostartPages.any { page -> tryStart(Intent().setComponent(page)) }
      when {
        opened -> "autostart"
        tryStart(appDetailsIntent()) -> "aplikasi"
        else -> null
      }
    }

    Function("openDataSaverSettings") {
      val direct = Intent(Settings.ACTION_IGNORE_BACKGROUND_DATA_RESTRICTIONS_SETTINGS, Uri.parse("package:${context.packageName}"))
      when {
        tryStart(direct) -> "data"
        tryStart(appDetailsIntent()) -> "aplikasi"
        else -> null
      }
    }
  }
}

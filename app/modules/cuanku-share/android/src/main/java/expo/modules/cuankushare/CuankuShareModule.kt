package expo.modules.cuankushare

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/** FileProvider milik modul ini (kelas sendiri supaya tidak bentrok dengan FileProvider pustaka lain di manifest). */
class CuankuShareFileProvider : FileProvider()

/** Kesalahan dengan kode yang dibaca aplikasi (src/domain/berbagi.ts → pesan ke user). */
class ShareException(code: String, message: String, cause: Throwable? = null) : CodedException(code, message, cause)

/**
 * Berbagi file ke aplikasi tertentu (Log Q-344 (3), Q-359): bukan menu Bagikan Android yang memuat semua aplikasi, tetapi
 * langsung ke aplikasi pilihan (WhatsApp / WhatsApp Business, Telegram, Google Drive), dan untuk nota pesanan langsung ke
 * chat WhatsApp pelanggan.
 *
 * Fungsi untuk JS:
 * - installedPackages(packages): nama paket dari daftar yang terpasang di HP ini (urutan tetap)
 * - shareFile(fileUri, mimeType, packageName, whatsappJid, text): membuka aplikasi tujuan dengan file itu terlampir. `whatsappJid`
 *   ("628…@s.whatsapp.net") membuka chat nomor itu di WhatsApp (cara tidak resmi tetapi umum; JS punya jalan kembali ke menu
 *   berbagi biasa bila gagal). `text` = teks yang ikut terkirim (keterangan gambar di WhatsApp, Log Q-384). Android tidak
 *   memberi tahu apakah file benar-benar terkirim.
 */
class CuankuShareModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun isInstalled(packageName: String): Boolean =
    try {
      // Android 13 mengganti tanda (flags) bilangan biasa dengan PackageInfoFlags
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        context.packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        context.packageManager.getPackageInfo(packageName, 0)
      }
      true
    } catch (_: PackageManager.NameNotFoundException) {
      false
    }

  override fun definition() = ModuleDefinition {
    Name("CuankuShare")

    Function("installedPackages") { packages: List<String> ->
      packages.filter { isInstalled(it) }
    }

    // Dijalankan di antrean utama (UI): membuka Activity aplikasi lain
    AsyncFunction("shareFile") { fileUri: String, mimeType: String, packageName: String?, whatsappJid: String?, text: String? ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      // Alamat dari JS berbentuk file:///…; FileProvider hanya menerima file di folder yang terdaftar (cuanku_share_paths)
      val file = Uri.parse(fileUri).path?.let { File(it) }
      if (file == null || !file.exists()) throw ShareException("FILE_TIDAK_ADA", "File tidak ditemukan: $fileUri")
      val contentUri = try {
        FileProvider.getUriForFile(context, "${context.packageName}.cuankushare", file)
      } catch (e: IllegalArgumentException) {
        throw ShareException("FILE_TIDAK_ADA", "File di luar folder yang boleh dibagikan: $fileUri", e)
      }
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = mimeType
        putExtra(Intent.EXTRA_STREAM, contentUri)
        // ClipData + izin baca: Android 10+ memberi izin baca file lewat ClipData, bukan hanya EXTRA_STREAM
        clipData = ClipData.newRawUri("", contentUri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (packageName != null) setPackage(packageName)
        if (whatsappJid != null) putExtra("jid", whatsappJid)
        if (text != null) putExtra(Intent.EXTRA_TEXT, text)
      }
      try {
        activity.startActivity(intent)
        true
      } catch (e: ActivityNotFoundException) {
        throw ShareException("TIDAK_TERPASANG", "Aplikasi tujuan tidak bisa dibuka: ${packageName ?: "(semua)"}", e)
      }
    }.runOnQueue(Queues.MAIN)
  }
}

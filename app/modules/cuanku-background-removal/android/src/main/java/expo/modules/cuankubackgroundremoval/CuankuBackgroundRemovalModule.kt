package expo.modules.cuankubackgroundremoval

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.net.Uri
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.tasks.Task
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenter
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Kesalahan dengan kode yang dibaca aplikasi (src/domain/hapus-latar.ts) untuk memilih pesan ke user. */
class BackgroundRemovalException(code: String, message: String, cause: Throwable? = null) : CodedException(code, message, cause)

/** Menunggu Task Google Play services di dalam coroutine (tanpa pustaka tambahan kotlinx-coroutines-play-services). */
private suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { continuation ->
  addOnSuccessListener { continuation.resume(it) }
  addOnFailureListener { continuation.resumeWithException(it) }
  addOnCanceledListener { continuation.cancel() }
}

/**
 * Hapus latar foto produk di HP (Log Q-274): ML Kit Subject Segmentation memisahkan benda utama dari latarnya, lalu benda itu
 * ditempel di atas latar putih (warna kartu produk), sehingga semua foto di daftar produk berlatar seragam. Berjalan tanpa
 * internet setelah modelnya diunduh Google Play services (sekali). HP tanpa layanan Google tidak bisa memakainya.
 *
 * Fungsi untuk JS:
 * - status(): "SIAP" | "PERLU_UNDUH" | "TIDAK_DIDUKUNG"
 * - prepare(): minta Play services mengunduh model lebih awal (mis. saat halaman Tambah Produk dibuka); "SIAP" | "MENGUNDUH"
 * - removeBackground(uri): alamat file JPEG baru (latar putih) di folder cache; foto asli tidak diubah
 */
class CuankuBackgroundRemovalModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  // Satu segmenter dipakai ulang: membuat klien baru setiap foto berarti memuat ulang model (lambat). Dibuat saat pertama
  // dibutuhkan, ditutup saat modul dibuang
  private var segmenter: SubjectSegmenter? = null

  private fun segmenter(): SubjectSegmenter =
    segmenter ?: SubjectSegmentation.getClient(SubjectSegmenterOptions.Builder().enableForegroundBitmap().build()).also { segmenter = it }

  private fun hasGoogleServices(): Boolean =
    GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS

  override fun definition() = ModuleDefinition {
    Name("CuankuBackgroundRemoval")

    AsyncFunction("status") Coroutine { ->
      if (!hasGoogleServices()) {
        "TIDAK_DIDUKUNG"
      } else {
        val available = ModuleInstall.getClient(context).areModulesAvailable(segmenter()).await().areModulesAvailable()
        if (available) "SIAP" else "PERLU_UNDUH"
      }
    }

    AsyncFunction("prepare") Coroutine { ->
      if (!hasGoogleServices()) throw BackgroundRemovalException("TIDAK_DIDUKUNG", "Google Play services tidak ada di HP ini")
      val request = ModuleInstallRequest.newBuilder().addApi(segmenter()).build()
      // Unduhan berjalan di latar oleh Play services; hasil di sini hanya "sudah ada" atau "sedang diunduh"
      val response = ModuleInstall.getClient(context).installModules(request).await()
      if (response.areModulesAlreadyInstalled()) "SIAP" else "MENGUNDUH"
    }

    AsyncFunction("removeBackground") Coroutine { uri: String ->
      if (!hasGoogleServices()) throw BackgroundRemovalException("TIDAK_DIDUKUNG", "Google Play services tidak ada di HP ini")
      val photo = withContext(Dispatchers.IO) { decode(uri) }
      val result =
        try {
          segmenter().process(InputImage.fromBitmap(photo, 0)).await()
        } catch (error: MlKitException) {
          // UNAVAILABLE = model belum selesai diunduh Play services: user diminta mencoba sebentar lagi, bukan gagal permanen
          if (error.errorCode == MlKitException.UNAVAILABLE) throw BackgroundRemovalException("BELUM_SIAP", "Model belum terunduh", error)
          throw BackgroundRemovalException("GAGAL", error.message ?: "Gagal memproses foto", error)
        }
      // Tidak ada benda yang dikenali (mis. foto polos / terlalu gelap): foto asli tetap dipakai
      val foreground = result.foregroundBitmap ?: throw BackgroundRemovalException("TIDAK_ADA_BENDA", "Tidak ada benda di foto")
      withContext(Dispatchers.IO) { saveOnWhite(foreground) }
    }

    OnDestroy {
      segmenter?.close()
      segmenter = null
    }
  }

  /**
   * Membaca foto (file:// atau content://). Foto produk sudah diperkecil ke 512 px oleh aplikasi; pengaman bila foto besar
   * lewat: diperkecil saat dibaca sampai sisi terpanjang ≤ 1024 px supaya memori HP murah tidak habis.
   */
  private fun decode(uri: String): Bitmap {
    val parsed = Uri.parse(uri)
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(parsed)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 1024) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    return context.contentResolver.openInputStream(parsed)?.use { BitmapFactory.decodeStream(it, null, options) }
      ?: throw BackgroundRemovalException("GAGAL", "Foto tidak bisa dibaca")
  }

  /** Benda (latar transparan) ditempel di atas latar putih, disimpan JPEG di folder cache; alamat file:// dikembalikan. */
  private fun saveOnWhite(foreground: Bitmap): String {
    val output = Bitmap.createBitmap(foreground.width, foreground.height, Bitmap.Config.ARGB_8888)
    Canvas(output).apply {
      drawColor(Color.WHITE)
      drawBitmap(foreground, 0f, 0f, null)
    }
    val file = File(context.cacheDir, "hapus-latar-${System.currentTimeMillis()}.jpg")
    // Kualitas 90: hasilnya masih diperkecil/dikompres lagi oleh alur simpan foto aplikasi (db/foto)
    FileOutputStream(file).use { output.compress(Bitmap.CompressFormat.JPEG, 90, it) }
    output.recycle()
    return Uri.fromFile(file).toString()
  }
}

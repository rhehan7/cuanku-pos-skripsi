package expo.modules.cuankugoogledrive

import android.accounts.Account
import android.app.Activity
import android.content.Context
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.ClearTokenRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.auth.api.identity.RevokeAccessRequest
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Scope
import com.google.android.gms.tasks.Task
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Kesalahan dengan kode yang dibaca aplikasi (src/backup/google-drive.ts → pesan ke user). */
class DriveAuthException(code: String, message: String, cause: Throwable? = null) : CodedException(code, message, cause)

/** Menunggu Task Google Play services di dalam coroutine (tanpa pustaka tambahan kotlinx-coroutines-play-services). */
private suspend fun <T> Task<T>.await(): T = suspendCancellableCoroutine { continuation ->
  addOnSuccessListener { continuation.resume(it) }
  addOnFailureListener { continuation.resumeWithException(it) }
  addOnCanceledListener { continuation.cancel() }
}

/** Izin "hanya file yang dibuat Cuanku" di Google Drive (Log Q-380): tidak bisa membaca file lain milik toko. */
private val DRIVE_FILE_SCOPE = Scope("https://www.googleapis.com/auth/drive.file")

/** Nomor permintaan layar izin Google (dicocokkan di OnActivityResult). */
private const val CONSENT_REQUEST = 0xC0D7

/**
 * Izin Google Drive untuk cadangan otomatis (Fitur 6 tahap 2, Log Q-380) lewat AuthorizationClient Google Identity
 * Services: toko memilih akun Google + menyetujui izin `drive.file` sekali; sesudahnya token akses diambil diam-diam
 * (tanpa layar) setiap kali cadangan diunggah. Unggahan sendiri lewat Drive REST API di JS (tanpa server Cuanku).
 *
 * Fungsi untuk JS:
 * - authorize(interactive): { accessToken, email }. `interactive` = boleh menampilkan layar izin Google (tombol [Hubungkan
 *   Google Drive]); false (unggah otomatis) → bila izin perlu diminta ulang, kode PERLU_IZIN (tanpa layar)
 * - clearToken(token): buang token yang ditolak Drive (kedaluwarsa) dari simpanan Play services, supaya diambil yang baru
 * - revoke(email): cabut izin Drive akun itu ([Putuskan])
 * Kode kesalahan: PERLU_IZIN, BATAL (layar izin ditutup), TIDAK_DIDUKUNG (tanpa Google Play services), GAGAL.
 */
class CuankuGoogleDriveModule : Module() {
  // Layar izin Google yang sedang menunggu hasil (satu saja pada satu waktu)
  private var pendingConsent: CompletableDeferred<AuthorizationResult>? = null

  private fun currentActivity(): Activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()

  /**
   * Konteks untuk izin tanpa layar: layar aplikasi bila sedang terbuka, selain itu konteks aplikasi. Backup malam berjalan
   * sebagai tugas latar tanpa layar (aplikasi tertutup), dan dulu `currentActivity()` di sini selalu gagal sehingga
   * salinan malam tidak pernah terunggah sampai aplikasi dibuka (temuan uji backup malam 03/12/2026, Log Q-465).
   */
  private fun silentContext(): Context =
    appContext.currentActivity ?: appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private fun result(authorization: AuthorizationResult): Map<String, Any?> =
    mapOf("accessToken" to authorization.accessToken, "email" to authorization.toGoogleSignInAccount()?.email)

  override fun definition() = ModuleDefinition {
    Name("CuankuGoogleDrive")

    AsyncFunction("authorize") Coroutine { interactive: Boolean ->
      // Layar izin hanya bisa dibuka dari layar aplikasi; ambil token diam-diam cukup konteks aplikasi (tugas latar)
      val client = if (interactive) Identity.getAuthorizationClient(currentActivity()) else Identity.getAuthorizationClient(silentContext())
      val request = AuthorizationRequest.builder().setRequestedScopes(listOf(DRIVE_FILE_SCOPE)).build()
      val authorization = try {
        client.authorize(request).await()
      } catch (e: ApiException) {
        throw DriveAuthException("TIDAK_DIDUKUNG", "Google Play services tidak bisa memberi izin: ${e.statusCode}", e)
      }
      if (!authorization.hasResolution()) return@Coroutine result(authorization)
      // Izin belum pernah diberikan / dicabut: perlu layar izin Google, hanya bila user sendiri menekan tombol
      if (!interactive) throw DriveAuthException("PERLU_IZIN", "Izin Google Drive perlu diminta lagi")
      val pending = authorization.pendingIntent ?: throw DriveAuthException("GAGAL", "Layar izin Google tidak tersedia")
      val consent = CompletableDeferred<AuthorizationResult>()
      pendingConsent = consent
      // Layar izin dibuka dari antrean utama (UI); hasilnya datang lewat OnActivityResult di bawah
      withContext(Dispatchers.Main) {
        currentActivity().startIntentSenderForResult(pending.intentSender, CONSENT_REQUEST, null, 0, 0, 0, null)
      }
      result(consent.await())
    }

    OnActivityResult { activity, payload ->
      if (payload.requestCode != CONSENT_REQUEST) return@OnActivityResult
      val consent = pendingConsent ?: return@OnActivityResult
      pendingConsent = null
      if (payload.resultCode != Activity.RESULT_OK) {
        // Layar Google juga tertutup (bukan OK) bila gagal, mis. tanpa internet ("[7] Network error", temuan di HP pemilik
        // 02/12/2026, Log Q-447). Status dari Google dibaca dulu: dibatalkan user (CANCELED / tanpa data) → BATAL (diam);
        // galat lain → GAGAL, supaya aplikasi menjelaskannya ("Periksa internet, lalu coba lagi"), bukan diam saja
        val status = payload.data?.let { data ->
          runCatching { Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(data) }.exceptionOrNull() as? ApiException
        }
        if (status != null && status.statusCode != CommonStatusCodes.CANCELED) {
          consent.completeExceptionally(DriveAuthException("GAGAL", "Izin Google gagal: ${status.statusCode}", status))
        } else {
          consent.completeExceptionally(DriveAuthException("BATAL", "Layar izin Google ditutup"))
        }
        return@OnActivityResult
      }
      try {
        consent.complete(Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(payload.data))
      } catch (e: ApiException) {
        consent.completeExceptionally(DriveAuthException("GAGAL", "Izin Google gagal: ${e.statusCode}", e))
      }
    }

    AsyncFunction("clearToken") Coroutine { token: String ->
      Identity.getAuthorizationClient(silentContext()).clearToken(ClearTokenRequest.builder().setToken(token).build()).await()
      true
    }

    AsyncFunction("revoke") Coroutine { email: String ->
      val request = RevokeAccessRequest.builder().setAccount(Account(email, "com.google")).setScopes(listOf(DRIVE_FILE_SCOPE)).build()
      Identity.getAuthorizationClient(currentActivity()).revokeAccess(request).await()
      true
    }
  }
}

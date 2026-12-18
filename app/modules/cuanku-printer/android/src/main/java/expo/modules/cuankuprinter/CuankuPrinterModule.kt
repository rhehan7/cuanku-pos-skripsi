package expo.modules.cuankuprinter

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.IOException
import java.util.Timer
import java.util.UUID
import kotlin.concurrent.schedule

/** Kesalahan printer dengan kode yang dibaca aplikasi (src/printer/printer.ts) untuk memilih pesan ke user. */
class PrinterException(code: String, message: String, cause: Throwable? = null) : CodedException(code, message, cause)

/**
 * Printer struk thermal lewat Bluetooth Classic (SPP), spesifikasi §2.7 "Printer yang didukung" (Log Q-188).
 * Hanya mengirim byte: isi nota dan perintah ESC/POS disusun di JS (src/domain/escpos.ts), jadi modul ini kecil dan
 * tidak bergantung merek printer. Satu sambungan sekaligus, karena aplikasi hanya memakai satu printer.
 *
 * Peringatan lint "MissingPermission" dimatikan untuk kelas ini karena setiap fungsi yang menyentuh Bluetooth sudah
 * memeriksa izin lebih dulu (requirePermission), tetapi lint tidak bisa melihat pemeriksaan di fungsi lain.
 */
@SuppressLint("MissingPermission")
class CuankuPrinterModule : Module() {
  /** Serial Port Profile: layanan standar printer Bluetooth Classic. */
  private val sppUuid: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
  private var socket: BluetoothSocket? = null
  private var connectedAddress: String? = null
  /** Sambung, kirim, dan putus tidak boleh berjalan bersamaan (mis. [Cetak] ditekan saat masih menyambung). */
  private val lock = Mutex()

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val adapter: BluetoothAdapter?
    get() = (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

  /** Penerima kabar "perangkat ditemukan" / "pencarian selesai" selama [Cari] berjalan; null = tidak sedang mencari. */
  private var discoveryReceiver: BroadcastReceiver? = null

  override fun definition() = ModuleDefinition {
    Name("CuankuPrinter")

    // Kabar ke JS selama pencarian printer (halaman Pilih Printer): satu per perangkat yang ditemukan, lalu selesai
    Events("onDeviceFound", "onDiscoveryFinished")

    Function("isSupported") { adapter != null }

    Function("isEnabled") { adapter?.isEnabled == true }

    /** Android 12+ butuh izin "Perangkat di sekitar" (BLUETOOTH_CONNECT); di bawahnya izin sudah ada sejak dipasang. */
    Function("hasPermission") { hasConnectPermission() }

    /** Izin mencari perangkat: Android 12+ BLUETOOTH_SCAN, Android 11 ke bawah izin lokasi (aturan Android). */
    Function("hasScanPermission") { hasScanPermission() }

    /**
     * Cari perangkat Bluetooth di sekitar (±12 detik, waktu dari Android). Setiap perangkat dikabarkan lewat event
     * onDeviceFound, lalu onDiscoveryFinished. Perangkat yang belum di-pair boleh dipilih: connect() memasangkannya dulu.
     */
    AsyncFunction("startDiscovery") Coroutine { ->
      requirePermission()
      if (!hasScanPermission()) {
        val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) "IZIN_CARI_DITOLAK" else "IZIN_LOKASI_DITOLAK"
        throw PrinterException(code, "Izin mencari perangkat belum diberikan")
      }
      val bt = requireEnabledAdapter()
      // Android 11 ke bawah: tanpa Lokasi menyala, pencarian "berhasil" tetapi tidak pernah menemukan apa pun
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S && !locationEnabled()) {
        throw PrinterException("LOKASI_MATI", "Lokasi HP belum menyala")
      }
      stopDiscovery(bt)
      val receiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
          when (intent.action) {
            BluetoothDevice.ACTION_FOUND -> intent.bluetoothDevice()?.let { sendEvent("onDeviceFound", deviceInfo(it, intent.getStringExtra(BluetoothDevice.EXTRA_NAME))) }
            BluetoothAdapter.ACTION_DISCOVERY_FINISHED -> {
              unregisterDiscovery()
              sendEvent("onDiscoveryFinished", mapOf<String, Any>())
            }
          }
        }
      }
      registerSystemReceiver(receiver, IntentFilter(BluetoothDevice.ACTION_FOUND).apply { addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED) })
      discoveryReceiver = receiver
      if (!bt.startDiscovery()) {
        unregisterDiscovery()
        throw PrinterException("GAGAL_MENCARI", "Pencarian Bluetooth tidak bisa dimulai")
      }
    }

    /** Hentikan pencarian (halaman ditutup / perangkat dipilih). Aman dipanggil walau tidak sedang mencari. */
    Function("stopDiscovery") { adapter?.let { stopDiscovery(it) } }

    /** Buka dialog sistem "Izinkan menyalakan Bluetooth?" (spesifikasi §2.7 "Bluetooth mati"). */
    Function("requestEnable") {
      requirePermission()
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      activity.startActivity(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE))
    }

    /** Perangkat yang sudah di-pair di pengaturan Bluetooth HP; printer (kelas Imaging) diurutkan paling atas. */
    AsyncFunction("pairedDevices") Coroutine { ->
      requirePermission()
      val bt = requireEnabledAdapter()
      val devices = bt.bondedDevices.orEmpty()
      devices
        .map { device -> deviceInfo(device) }
        .sortedWith(compareByDescending<Map<String, Any>> { it["isPrinter"] as Boolean }.thenBy { it["name"] as String })
    }

    /**
     * Sambungkan ke printer. Batas waktu sambung 10 detik (spesifikasi §2.7 "Dialog Menghubungkan"): soket ditutup paksa
     * supaya connect() yang menggantung langsung gagal; semua percobaan berbagi batas waktu itu, jadi printer yang mati
     * tetap dilaporkan dalam ±10 detik. Urutan percobaan (sebagian printer murah hanya menerima salah satunya):
     * 1. layanan printer (SPP) aman (secure), 2. SPP tanpa enkripsi (insecure),
     * 3–4. cadangan (Log Q-192): langsung ke saluran 1, aman lalu tanpa enkripsi, untuk printer yang salah melaporkan
     *    layanannya (sambungan 1–2 gagal walau printer menyala; cara umum aplikasi kasir Android).
     *
     * Perangkat yang belum di-pair: sambungan aman membuat Android memasangkannya lewat Bluetooth Classic (dialog pairing /
     * kode PIN), jadi percobaan pertama diberi waktu 60 detik supaya user sempat mengetik kodenya. Sengaja tidak memakai
     * createBond(): perangkat yang mendukung dua jenis Bluetooth (mis. laptop) bisa dipasangkan Android lewat BLE, yang
     * tidak bisa dipakai printer SPP (temuan uji pemilik 10/11/2026: laptop mencatat HP sebagai "Bluetooth LE Device").
     */
    AsyncFunction("connect") Coroutine { address: String ->
      lock.withLock {
        requirePermission()
        val bt = requireEnabledAdapter()
        closeSocket()
        val device = try {
          bt.getRemoteDevice(address)
        } catch (e: IllegalArgumentException) {
          throw PrinterException("ALAMAT_SALAH", "Alamat printer tidak valid: $address", e)
        }
        // Pencarian yang masih berjalan memperlambat / menggagalkan sambungan Bluetooth, jadi dihentikan dulu
        stopDiscovery(bt)
        val wasPaired = device.bondState == BluetoothDevice.BOND_BONDED
        withContext(Dispatchers.IO) {
          var lastError: IOException? = null
          val attempts: List<() -> BluetoothSocket?> = listOf(
            { device.createRfcommSocketToServiceRecord(sppUuid) },
            { device.createInsecureRfcommSocketToServiceRecord(sppUuid) },
            { channelSocket(device, "createRfcommSocket") },
            { channelSocket(device, "createInsecureRfcommSocket") },
          )
          // Belum di-pair: percobaan pertama memicu dialog pairing, jadi batasnya 60 detik (sempat mengetik PIN)
          val deadline = System.currentTimeMillis() + if (wasPaired) CONNECT_TIMEOUT_MS else PAIR_TIMEOUT_MS
          for (make in attempts) {
            val timeout = deadline - System.currentTimeMillis()
            if (timeout < MIN_ATTEMPT_MS) break
            val candidate = runCatching { make() }.getOrNull() ?: continue
            val timer = Timer().apply { schedule(timeout) { runCatching { candidate.close() } } }
            try {
              candidate.connect()
              timer.cancel()
              socket = candidate
              connectedAddress = address
              return@withContext
            } catch (e: IOException) {
              timer.cancel()
              runCatching { candidate.close() }
              lastError = e
            }
          }
          // Belum di-pair dan tetap belum di-pair: pairing ditolak / kode salah / perangkat tidak menjawab
          val code = if (!wasPaired && device.bondState != BluetoothDevice.BOND_BONDED) "GAGAL_PAIR" else "TIDAK_MERESPONS"
          throw PrinterException(code, "Printer tidak merespons: ${lastError?.message}", lastError)
        }
        deviceInfo(device)
      }
    }

    /**
     * Kirim byte ke printer (nota ESC/POS) per potongan `chunkSize` byte dengan jeda `pauseMs`, karena sebagian printer
     * murah memorinya kecil dan membuang data bila gambar dikirim sekaligus. Ukuran dan jeda diatur dari aplikasi
     * (src/printer/printer.ts, Log Q-192), supaya bisa disetel saat uji printer asli tanpa build ulang.
     */
    AsyncFunction("write") Coroutine { data: ByteArray, chunkSize: Int, pauseMs: Int ->
      // Dibatasi ke nilai yang masuk akal: potongan 16–4096 byte, jeda 0–1000 ms
      val chunk = chunkSize.coerceIn(16, 4096)
      val pause = pauseMs.coerceIn(0, 1000).toLong()
      lock.withLock {
        val s = socket ?: throw PrinterException("BELUM_TERSAMBUNG", "Printer belum tersambung")
        withContext(Dispatchers.IO) {
          try {
            val out = s.outputStream
            var offset = 0
            while (offset < data.size) {
              val size = minOf(chunk, data.size - offset)
              out.write(data, offset, size)
              out.flush()
              offset += size
              if (offset < data.size && pause > 0) delay(pause)
            }
          } catch (e: IOException) {
            // Printer mati / di luar jangkauan setelah tersambung: sambungan dianggap putus
            closeSocket()
            throw PrinterException("TERPUTUS", "Sambungan ke printer terputus: ${e.message}", e)
          }
        }
        data.size
      }
    }

    AsyncFunction("disconnect") Coroutine { ->
      lock.withLock { closeSocket() }
    }

    /** Alamat printer yang sedang tersambung, atau null. */
    Function("connectedAddress") { if (socket?.isConnected == true) connectedAddress else null }

    OnDestroy {
      unregisterDiscovery()
      closeSocket()
    }
  }

  /**
   * Data perangkat untuk JS. `nameHint` = nama dari kabar "perangkat ditemukan" (kadang ada walau device.name belum terisi).
   * Nama dirapikan (spasi ganda/tab dibuang); perangkat yang tidak menyiarkan nama ditandai hasName=false dan namanya
   * diganti alamatnya, supaya aplikasi bisa menyembunyikannya (umumnya jam, HP, sensor BLE; temuan uji 10/11/2026).
   */
  private fun deviceInfo(device: BluetoothDevice, nameHint: String? = null): Map<String, Any> {
    val major = device.bluetoothClass?.majorDeviceClass
    val name = (device.name ?: nameHint)?.replace(Regex("\\s+"), " ")?.trim()?.takeIf { it.isNotEmpty() }
    return mapOf(
      "name" to (name ?: device.address),
      "hasName" to (name != null),
      "address" to device.address,
      // Printer biasanya melapor kelas "Imaging"; printer tanpa kelas (0x1F00) tetap boleh dipilih
      "isPrinter" to (major == BluetoothClass.Device.Major.IMAGING),
      // Kelas utama mentah, supaya aplikasi bisa menyembunyikan yang jelas bukan printer (earphone, HP, laptop)
      "majorClass" to (major ?: BluetoothClass.Device.Major.UNCATEGORIZED),
      "paired" to (device.bondState == BluetoothDevice.BOND_BONDED),
      // Hanya Bluetooth hemat daya (BLE): tidak punya SPP, jadi tidak bisa menjadi printer untuk modul ini
      "bleOnly" to (device.type == BluetoothDevice.DEVICE_TYPE_LE),
    )
  }

  /**
   * Kabar Bluetooth dikirim layanan Bluetooth sistem (proses lain), jadi penerimanya harus "exported" (wajib disebut sejak
   * Android 13). Aman: aksi ini dilindungi sistem, aplikasi lain tidak bisa mengirim kabar palsu.
   */
  private fun registerSystemReceiver(receiver: BroadcastReceiver, filter: IntentFilter) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
    } else {
      context.registerReceiver(receiver, filter)
    }
  }

  private fun unregisterDiscovery() {
    discoveryReceiver?.let { runCatching { context.unregisterReceiver(it) } }
    discoveryReceiver = null
  }

  /**
   * Hentikan pencarian. Android 12+ mewajibkan izin BLUETOOTH_SCAN untuk cancelDiscovery(); tanpa izin itu aplikasi juga
   * tidak mungkin sedang mencari, jadi dilewati (temuan uji pemilik 10/11/2026: connect() gagal SecurityException).
   */
  private fun stopDiscovery(bt: BluetoothAdapter) {
    unregisterDiscovery()
    if (hasScanPermission() || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) runCatching { bt.cancelDiscovery() }
  }

  /**
   * Soket langsung ke saluran RFCOMM 1 tanpa menanyakan daftar layanan printer (SDP). Fungsi ini disembunyikan Android
   * (tidak ada di SDK resmi), jadi dipanggil lewat refleksi; bila Android memblokirnya, hasilnya null dan dilewati.
   */
  private fun channelSocket(device: BluetoothDevice, method: String): BluetoothSocket? =
    runCatching { device.javaClass.getMethod(method, Int::class.javaPrimitiveType).invoke(device, 1) as BluetoothSocket }.getOrNull()

  private fun Intent.bluetoothDevice(): BluetoothDevice? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
    } else {
      @Suppress("DEPRECATION")
      getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
    }

  private fun granted(permission: String) = context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  private fun hasConnectPermission(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || granted(Manifest.permission.BLUETOOTH_CONNECT)

  private fun hasScanPermission(): Boolean =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) granted(Manifest.permission.BLUETOOTH_SCAN) else granted(Manifest.permission.ACCESS_FINE_LOCATION)

  private fun locationEnabled(): Boolean {
    val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return true
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      lm.isLocationEnabled
    } else {
      @Suppress("DEPRECATION")
      lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
    }
  }

  private fun requirePermission() {
    if (!hasConnectPermission()) throw PrinterException("IZIN_DITOLAK", "Izin Perangkat di sekitar belum diberikan")
  }

  private fun requireEnabledAdapter(): BluetoothAdapter {
    val bt = adapter ?: throw PrinterException("TANPA_BLUETOOTH", "HP ini tidak punya Bluetooth")
    if (!bt.isEnabled) throw PrinterException("BLUETOOTH_MATI", "Bluetooth belum menyala")
    return bt
  }

  private fun closeSocket() {
    runCatching { socket?.close() }
    socket = null
    connectedAddress = null
  }

  private companion object {
    const val CONNECT_TIMEOUT_MS = 10_000L
    const val PAIR_TIMEOUT_MS = 60_000L
    /** Sisa waktu minimum supaya percobaan sambung berikutnya masih masuk akal dicoba. */
    const val MIN_ATTEMPT_MS = 1_500L
  }
}

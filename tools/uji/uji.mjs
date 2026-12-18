// Penjalan uji otomatis (pemilik 03/11/2026, Log bagian 5 "Proses pengembangan dibuat lebih efisien").
// Pakai: node uji.mjs <nama uji...> | semua   [--paralel=3]
//   Contoh: node uji.mjs t01 p01 header check      → hanya uji itu
//           node uji.mjs semua                     → semua uji alur (uji yang butuh CMS ikut, Docker dinyalakan sendiri)
// Uji alur dijalankan paralel (tidak mengukur waktu, jadi aman); yang ditampilkan hanya baris GAGAL + ringkasan.
// Butuh Metro `app` di port 8081. Uji bertanda CMS menyalakan Docker + server CMS sendiri lalu mematikannya lagi
// (kecuali Docker memang sudah menyala sebelumnya).
import { execFileSync, spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO = fileURLToPath(new URL('../..', import.meta.url));
const NODE = process.execPath;

/** Nama uji → skrip + argumen. `cms`: butuh Docker + server CMS. */
const TESTS = {
  // Uji paling lama di depan supaya dimulai lebih dulu saat `semua` (waktu total lebih pendek). P-09 dipecah per ukuran
  // supaya berjalan paralel; sebelum commit sertakan keduanya.
  p09: { args: ['p09-check.mjs', 'w393'] },
  p09_360: { args: ['p09-check.mjs', 'w360'] },
  t01: { args: ['t01-check.mjs'] },
  t02: { args: ['t02-check.mjs'] },
  t03: { args: ['t03-check.mjs'] },
  t05: { args: ['t05-check.mjs'] },
  t06: { args: ['t06-check.mjs'] },
  t07: { args: ['t07-check.mjs'] },
  t08: { args: ['t08-check.mjs'] },
  t10: { args: ['t10-check.mjs'] },
  t12: { args: ['t12-check.mjs'] },
  t13: { args: ['t13-check.mjs'] },
  t16: { args: ['t16-check.mjs'] },
  pin: { args: ['pin-check.mjs'] },
  t15: { args: ['t15-check.mjs'] },
  t14: { args: ['t14-check.mjs'] },
  t20: { args: ['t20-check.mjs'] },
  l01: { args: ['l01-check.mjs'] },
  qris: { args: ['qris-check.mjs'] },
  foto: { args: ['foto-check.mjs'] },
  rencana: { args: ['rencana-check.mjs'] },
  loyalitas: { args: ['loyalitas-check.mjs'] },
  migrasi: { args: ['--no-warnings', 'migrasi-check.mjs'] },
  // Bug audit terarah 07/12/2026 + uji acak uang & stok, lewat kode penyimpanan HP (tanpa Metro)
  audit: { args: ['--no-warnings', 'audit-check.mjs'] },
  acak: { args: ['--no-warnings', 'acak-check.mjs'] },
  harga: { args: ['--no-warnings', 'harga-acak-check.mjs'] },
  auditlayar: { args: ['audit-layar-check.mjs'] },
  p01: { args: ['p01-check.mjs'] },
  p03: { args: ['p03-check.mjs'] },
  p04: { args: ['p04-check.mjs'] },
  p05: { args: ['p05-check.mjs'] },
  p06: { args: ['p06-check.mjs'] },
  p07: { args: ['p07-check.mjs'] },
  p12: { args: ['p12-check.mjs'] },
  u01: { args: ['u01-check.mjs'] },
  u02: { args: ['u02-test.mjs'] },
  u04: { args: ['u04-check.mjs'] },
  k04: { args: ['k04-test.mjs'] },
  k05: { args: ['k05-test.mjs'] },
  keypad: { args: ['keypad-close-check.mjs'] },
  header: { args: ['header-check.mjs'] },
  tumpukan: { args: ['tumpukan-check.mjs'] },
  stokmenipis: { args: ['lowstock-link.mjs'] },
  // Sapuan semua rute (tombol berdampingan sama tinggi) dan semua lembar/dialog yang sering dipakai (pemilik 17–18/11/2026:
  // tombol beda tinggi di lembar Saring lolos karena lembar tidak tersapu). Jalankan keduanya bila komponen bersama berubah
  tombol: { args: ['tombol-check.mjs'] },
  lembar: { args: ['lembar-check.mjs'] },
  periode: { args: ['laporan-periode-check.mjs'] },
  tabsempit: { args: ['tab-sempit-check.mjs'] },
  namatoko: { args: ['q268-check.mjs'] },
  kelompok: { args: ['q237-check.mjs'] },
  r15: { args: ['r15-check.mjs'] },
  r16: { args: ['r16-check.mjs'] },
  r18: { args: ['r18-check.mjs'] },
  // Tombol/teks tertimbun bilah navigasi Android (tiruan 48 dp di web, Log Q-283): semua rute + semua lembar
  bilah: { args: ['bilah-check.mjs'] },
  bilahlembar: { args: ['lembar-check.mjs'], env: { BILAH: '48' } },
  r20: { args: ['q282-shots.mjs'] },
  // Pembanding UAT (Log Q-284, Q-286) dan pratinjau Pesanan (Q-285)
  uat: { args: ['q284-check.mjs'] },
  uatad: { args: ['q286-check.mjs'] },
  pesanan: { args: ['q285-check.mjs'] },
  // Stok Menipis sinkron dengan Rencana / Sedang Belanja / Riwayat di setiap tahap (Log Q-305)
  stoksinkron: { args: ['q305-check.mjs', 'semua'] },
  // Periode Loyalitas Aktif bisa diubah nama & Tanggal Selesai (Log Q-318)
  periodeaktif: { args: ['q318-check.mjs'] },
  // Dibayar dari Saldo QRIS (Log Q-319) + dialog keranjang berisi di Nota Pesanan (Q-322)
  bayarqris: { args: ['q319-check.mjs'] },
  tilerencana: { args: ['q326-check.mjs'] },
  // Pilih produk untuk Rencana Belanja (Log Q-328)
  pilihrencana: { args: ['q328-check.mjs'] },
  // Kartu Stok Barang di Laporan (Log Q-329)
  stokbarang: { args: ['q329-check.mjs'] },
  // Tombol pratinjau contoh Harga Modal dibulatkan (Log Q-336)
  contohpembulatan: { args: ['q336-check.mjs'] },
  // Ikon keterangan di tengah baris pertama teks (Log Q-341)
  ikonketerangan: { args: ['q341-check.mjs'] },
  // Backup & Restore versi web (Fitur 6, Log Q-342)
  backup: { args: ['backup-check.mjs'] },
  // Kelengkapan Backup & Restore versi HP dengan SQLite Node, tanpa HP (Log Q-344)
  backuphp: { args: ['backup-native-check.mjs'] },
  // Pengaturan Toko → Getar saat menekan (Log Q-290)
  getar: { args: ['q290-check.mjs'] },
  // Baris pilihan 📅 … ▼ dua baris: ▼ setelah baris terpanjang, ikon di tengah baris pertama (Log Q-372)
  barispilihan: { args: ['q372-check.mjs'] },
  // Loyalitas: hutang belum lunas = keadaan hari ini, Keuntungan diterima saat lunas, dialog cara hitung (Log Q-374)
  hutangperiode: { args: ['q374-check.mjs'] },
  // Layar potong foto produk sendiri: geser, perbesar, putar, Selesai (Log Q-385)
  potongfoto: { args: ['q385-check.mjs'] },
  // Pembanding UAT F (ukuran huruf) & H (hapus barang Keranjang), Log Q-289
  uatfh: { args: ['q289-check.mjs'] },
  check393: { args: ['check.mjs', '393', '780'] },
  check360: { args: ['check.mjs', '360', '800'] },
  u03_393: { args: ['u03-check.mjs', '393', '780'], cms: true },
  u03_360: { args: ['u03-check.mjs', '360', '800'], cms: true },
  titikaman: { args: ['titik-aman.mjs'], cms: true },
  cmsrefresh: { args: ['cms-autorefresh.mjs'], cms: true },
  pincms: { args: ['pin-cms-check.mjs'], cms: true },
  // Sakelar fitur Pesanan di CMS + migrasi server 008 (Log Q-294)
  fiturpesanan: { args: ['fitur-pesanan-check.mjs'], cms: true },
  laporankesalahan: { args: ['laporan-kesalahan-check.mjs'], cms: true },
};

const argv = process.argv.slice(2);
const parallel = Number(argv.find((a) => a.startsWith('--paralel='))?.split('=')[1] ?? 3);
const names = argv.filter((a) => !a.startsWith('--'));
const chosen = names.includes('semua') ? Object.keys(TESTS) : names;
const unknown = chosen.filter((n) => !TESTS[n]);
if (!chosen.length || unknown.length) {
  console.log(`Nama uji tidak dikenal: ${unknown.join(', ') || '(kosong)'}\nPilihan: ${Object.keys(TESTS).join(' ')} | semua`);
  process.exit(2);
}

// Baris gagal: berawalan GAGAL; skrip lama (u02, k04, k05) yang menulis "nama: false"; atau hasil cek tata letak
// "… @393: <masalah>" yang bukan OK (keterangan sesudah OK boleh, mis. "@393: OK | Penjualan: B …")
const isFail = (line) =>
  /^GAGAL/.test(line) || /\bGAGAL\b/.test(line.split(' (')[0]) || /: false\b/.test(line) || (/@\d+: /.test(line) && !/@\d+: OK\b/.test(line) && !/^OK/.test(line));

function run(name) {
  /*
 * Docker Desktop yang gagal menyala menampilkan jendela error dan tetap terbuka, sehingga percobaan berikutnya juga gagal
 * (pemilik 19/11/2026: "tidak bisakah ketika terjadi kondisi seperti ini lu sendiri yang close 'jendela error' nya?").
 * Jendela ditutup seperti menekan [Quit] (CloseMainWindow), lalu sisa proses Docker Desktop dan perintah
 * `docker desktop start` yang macet dihentikan. TIDAK PERNAH memilih "Reset to factory defaults" (menghapus volume CMS);
 * data CMS ada di volume Docker dan tidak tersentuh.
 */
function quitDockerDesktop() {
  const ps = [
    "Get-Process 'Docker Desktop' -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }",
    'Start-Sleep -Seconds 8',
    "Get-Process 'Docker Desktop' -ErrorAction SilentlyContinue | Stop-Process -Force",
    // Perintah `docker desktop start` milik skrip ini yang masih menunggu
    "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*desktop start*' -and ($_.Name -eq 'docker.exe' -or $_.Name -eq 'docker-desktop.exe') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
  ].join('; ');
  sh('powershell', ['-NoProfile', '-Command', ps], REPO, 60_000);
}

const t0 = Date.now();
  return new Promise((resolve) => {
    // windowsHide: proses anak tidak membuka jendela terminal yang berkedip di layar pemilik (pemilik 30/11/2026)
    const child = spawn(NODE, TESTS[name].args, { cwd: HERE, windowsHide: true, env: { ...process.env, MSYS_NO_PATHCONV: '1', ...TESTS[name].env } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => {
      const lines = out.split(/\r?\n/).filter(Boolean);
      // "n GAGAL" di akhir skrip adalah ringkasan, bukan kegagalan
      const fails = lines.filter((l) => isFail(l) && !/^\d+ GAGAL$/.test(l.trim()));
      const okCount = lines.filter((l) => /^OK/.test(l) || /: OK\b/.test(l) || /: true\b/.test(l)).length;
      resolve({ name, code, fails, okCount, secs: Math.round((Date.now() - t0) / 1000), tail: code ? lines.slice(-5) : [] });
    });
  });
}

function report(r) {
  const bad = r.code || r.fails.length;
  console.log(`${bad ? '✘' : '✔'} ${r.name} (${r.okCount} OK, ${r.secs} dtk)`);
  for (const f of r.fails) console.log(`    ${f}`);
  if (r.code && !r.fails.length) for (const l of r.tail) console.log(`    ${l}`);
}

async function pool(list) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const name = list[next++];
      const r = await run(name);
      results.push(r);
      report(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, list.length) }, worker));
  return results;
}

// `timeout` (ms): perintah yang bisa macet (mis. `docker desktop start` saat Docker Desktop gagal) tidak menahan skrip selamanya
const sh = (cmd, args, cwd = REPO, timeout = undefined) => {
  try {
    return execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], timeout, windowsHide: true }).toString();
  } catch (e) {
    return String(e.stdout ?? '') + String(e.stderr ?? '');
  }
};
const dockerUp = () => /^\d/.test(sh('docker', ['info', '--format', '{{.ServerVersion}}']).trim());
// `hasStopped`: berhenti menunggu lebih awal bila prosesnya sudah mati (mis. server CMS yang berhenti sendiri)
const waitFor = async (url, tries = 90, hasStopped = () => false) => {
  for (let i = 0; i < tries; i++) {
    if (hasStopped()) return false;
    try {
      if ((await fetch(url)).ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
};

/*
 * Docker Desktop 4.90 di komputer pemilik meninggalkan file socket terkunci setiap kali dimatikan
 * (`...\Docker\run\sailor-ingest.sock`, `...\docker-secrets-engine\engine.sock`); penyalaan berikutnya gagal dengan
 * "The file cannot be accessed by the system". File itu tidak bisa dihapus (juga setelah restart), jadi sebelum Docker
 * dinyalakan foldernya diganti nama (`...-lama-<waktu>`) dan Docker membuat folder baru. Folder itu hanya berisi socket
 * kosong, tidak ada data yang dihapus; data CMS ada di volume Docker (Log 05/11/2026).
 */
function clearStaleDockerSockets() {
  const local = join(homedir(), 'AppData', 'Local');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  for (const [dir, sock] of [
    [join(local, 'Docker', 'run'), 'sailor-ingest.sock'],
    [join(local, 'docker-secrets-engine'), 'engine.sock'],
  ]) {
    // Dicek lewat daftar isi folder: file socket yang terkunci gagal dibaca (stat), jadi existsSync menganggapnya tidak ada
    let names = [];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    if (!names.includes(sock)) continue;
    try {
      renameSync(dir, `${dir}-lama-${stamp}`);
    } catch (e) {
      console.log(`Peringatan: folder socket Docker tidak bisa diganti nama (${dir}): ${e.message}`);
    }
  }
}

const t0 = Date.now();
if (!(await waitFor('http://localhost:8081/status', 5))) {
  console.log('Metro (port 8081) belum menyala. Jalankan konfigurasi `app` dulu.');
  process.exit(2);
}
const plain = chosen.filter((n) => !TESTS[n].cms);
const cms = chosen.filter((n) => TESTS[n].cms);
const results = await pool(plain);

// Docker sudah menyala sebelum uji (dibiarkan menyala sesudahnya) / berhasil dinyalakan untuk uji CMS
let wasUp = false;
let dockerOk = false;
if (cms.length) {
  // Docker + CMS hanya selama uji yang membutuhkannya (pemilik 03/11/2026: Docker dimatikan bila tidak dipakai)
  wasUp = dockerUp();
  /*
   * Docker Desktop kadang gagal di tengah penyalaan karena socket secrets engine yang baru ia buat sendiri terkunci
   * ("rename engine.sock engine.sock.stale: The file cannot be accessed", 11/11/2026), lalu `docker desktop start` macet.
   * Karena itu: batas waktu 4 menit, dan bila gagal Docker dimatikan, folder socket diganti nama lagi, lalu dicoba sekali lagi.
   */
  const startDocker = () => {
    clearStaleDockerSockets();
    sh('docker', ['desktop', 'start'], REPO, 240_000);
    return dockerUp();
  };
  dockerOk = wasUp;
  if (!wasUp) {
    dockerOk = startDocker();
    if (!dockerOk) {
      console.log('Docker Desktop gagal menyala: jendela error ditutup ([Quit]), dicoba sekali lagi…');
      quitDockerDesktop();
      sh('docker', ['desktop', 'stop'], REPO, 120_000);
      dockerOk = startDocker();
    }
  }
  if (!dockerOk) {
    // Jangan pernah diam: uji CMS dicatat GAGAL (bukan dilewati diam-diam) dengan cara memperbaikinya
    console.log('✘ Docker Desktop tidak bisa dinyalakan; uji CMS tidak dijalankan. Jendela error sudah ditutup otomatis ([Quit]); coba jalankan ulang uji CMS. JANGAN pernah Reset to factory defaults.');
    quitDockerDesktop();
    for (const name of cms) results.push({ name, code: 1, fails: ['Docker Desktop tidak menyala'], tail: [] });
    // Docker yang setengah menyala dimatikan lagi (Docker hanya menyala saat perlu)
    if (!wasUp) sh('docker', ['desktop', 'stop'], REPO, 120_000);
  }
}

if (cms.length && dockerOk) {
  // CMS yang sudah menyala (mis. sedang dicoba pemilik) dipakai apa adanya: database dan server tidak dimatikan sesudah uji
  const cmsWasUp = wasUp && (await waitFor('http://localhost:3000/masuk', 1));
  // --wait: database sudah siap menerima koneksi sebelum server CMS dinyalakan
  if (!cmsWasUp) sh('docker', ['compose', 'up', '-d', '--wait'], `${REPO}/server`, 180_000);
  // Keluaran server CMS ditulis ke file log (dulu dibuang): bila server gagal menyala/mati di tengah uji, akhir lognya
  // ditampilkan supaya penyebabnya langsung terlihat (uji menyeluruh 03/12/2026, Log Q-456)
  const serverLog = join(tmpdir(), 'cuanku-uji-cms.log');
  const logFd = cmsWasUp ? null : openSync(serverLog, 'w');
  const startServer = () =>
    spawn(NODE, ['cms/node_modules/next/dist/bin/next', 'dev', 'cms', '--port', '3000', '--hostname', '0.0.0.0'], { cwd: REPO, stdio: ['ignore', logFd, logFd], windowsHide: true });
  let server = cmsWasUp ? null : startServer();
  /*
   * Server siap = halaman masuk terbuka DAN servernya masih hidup beberapa detik kemudian. Next.js 16.4.3 kadang berhenti
   * sendiri tepat sesudah melayani permintaan pertama untuk menampilkan pengingat pembaruan keamanan ("This command stopped
   * to show the upgrade recommendation. Retry the same command to continue."), sehingga uji CMS gagal "connection refused"
   * (uji menyeluruh 03/12/2026, Log Q-456). Sesuai pesannya, server dinyalakan sekali lagi. Pembaruan Next.js sendiri
   * keputusan pemilik.
   */
  const isServerReady = async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const isOpen = await waitFor('http://localhost:3000/masuk', 90, () => server !== null && server.exitCode !== null);
      if (!server) return isOpen;
      if (isOpen) await new Promise((r) => setTimeout(r, 8000));
      if (server.exitCode === null) return isOpen;
      console.log('  server CMS berhenti sendiri setelah menyala (pengingat pembaruan Next.js); dinyalakan sekali lagi');
      server = startServer();
    }
    return false;
  };
  const showServerLog = () => {
    if (!server) return;
    const lines = readFileSync(serverLog, 'utf8').split(/\r?\n/).filter(Boolean).slice(-15);
    console.log(`    Akhir log server CMS (${serverLog}):`);
    for (const line of lines) console.log(`      ${line}`);
  };
  try {
    if (await isServerReady()) {
      // Uji CMS memakai data toko contoh yang sama → satu per satu
      for (const name of cms) {
        const r = await run(name);
        results.push(r);
        report(r);
      }
    } else {
      // Jangan pernah diam: dicatat GAGAL (dulu ringkasan tetap "SEMUA LOLOS · 0 uji")
      console.log('✘ server CMS tidak menyala dalam 3 menit; uji CMS tidak dijalankan');
      for (const name of cms) results.push({ name, code: 1, fails: ['server CMS tidak menyala'], tail: [] });
    }
    if (results.some((r) => cms.includes(r.name) && (r.code || r.fails.length))) showServerLog();
  } finally {
    // Hentikan server CMS beserta proses anaknya (Windows: taskkill /T untuk proses yang dijalankan skrip ini saja); yang
    // sudah menyala sebelum uji dibiarkan
    if (server) {
      sh('taskkill', ['/pid', String(server.pid), '/T', '/F']);
      closeSync(logFd);
      sh('docker', ['compose', 'stop'], `${REPO}/server`);
    }
    if (!wasUp) sh('docker', ['desktop', 'stop']);
  }
}

const failed = results.filter((r) => r.code || r.fails.length);
console.log(`\n${failed.length ? `${failed.length} uji ada yang GAGAL: ${failed.map((r) => r.name).join(', ')}` : 'SEMUA LOLOS'} · ${results.length} uji · ${Math.round((Date.now() - t0) / 60000)} menit`);
process.exit(failed.length ? 1 : 0);

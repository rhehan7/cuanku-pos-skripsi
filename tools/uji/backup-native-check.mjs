/**
 * Kelengkapan Backup & Restore versi HP (Fitur 6, permintaan pemilik 20/11/2026, Log Q-344): kode aplikasi asli
 * (`app/src/db/cadangan.ts` + domain) dijalankan dengan SQLite Node (node:sqlite) dan folder foto sungguhan di folder
 * sementara, tanpa HP. Modul Expo diganti tiruan kecil: SQLite (serialize / deserialize / backup API lewat file sementara),
 * expo-file-system (folder sungguhan), kv-store (Map), sharing (dicatat).
 *
 * Diperiksa:
 *  A. HP yang sama: data diisi lewat fungsi aplikasi (produk + foto, pelanggan, transaksi tunai & hutang + cicilan,
 *     Barang Masuk, Rencana → Sedang → Riwayat Belanja, periode Loyalitas, catatan kas, pengaturan, QRIS foto) → cadangan →
 *     data diubah / dihapus → restore → SETIAP BARIS SETIAP TABEL sama persis dengan saat dicadangkan, foto sama byte per
 *     byte, pengaturan sama, aktivasi CMS HP ini tidak berubah, keranjang dikosongkan, cadangan pengaman ada dan bisa
 *     mengembalikan keadaan sebelum restore.
 *  B. Pindah HP / install ulang (HP kosong, folder aplikasi berbeda): restore dari file yang sama → semua tabel sama
 *     (alamat foto mengikuti folder HP baru dan filenya ada, isinya sama), nomor HP (installation id) tetap milik HP baru.
 *  C. Cadangan dari versi aplikasi lama (database versi 16) → dipulihkan lalu dimigrasi ke versi terbaru.
 * Jalankan: node tools/uji/backup-native-check.mjs (Node 22). Hanya menampilkan ringkasan + yang GAGAL.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync, backup } from 'node:sqlite';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '../../app/src');
const require = createRequire(path.resolve(here, '../../app/package.json'));
const ts = require('typescript');
const base = mkdtempSync(path.join(os.tmpdir(), 'cuanku-backup-'));
const slash = (p) => p.replace(/\\/g, '/');

// --- Tiruan SQLite: adaptor yang isi database-nya bisa diganti (backupDatabaseAsync) --------------------------------
let tmpN = 0;
const tmpFile = () => path.join(base, `sementara-${tmpN++}.db`);
function makeAdapter(db) {
  const a = {
    db,
    swap(next) {
      a.db.close();
      a.db = next;
    },
    execSync: (sql) => a.db.exec(sql),
    runSync: (sql, params = []) => a.db.prepare(sql).run(...params),
    getFirstSync: (sql, params = []) => a.db.prepare(sql).get(...params) ?? null,
    // Versi async (pemeriksaan cadangan berjalan async di HP, Log Q-446)
    getFirstAsync: async (sql, params = []) => a.db.prepare(sql).get(...params) ?? null,
    getAllSync: (sql, params = []) => a.db.prepare(sql).all(...params),
    withTransactionSync: (fn) => {
      a.db.exec('BEGIN');
      try {
        fn();
        a.db.exec('COMMIT');
      } catch (e) {
        a.db.exec('ROLLBACK');
        throw e;
      }
    },
    // serialize = salinan utuh database (lewat backup ke file sementara, setara sqlite3_serialize)
    serializeAsync: async () => {
      const f = tmpFile();
      await backup(a.db, f);
      return new Uint8Array(readFileSync(f));
    },
    closeSync: () => {
      try {
        a.db.close();
      } catch {
        /* sudah tertutup */
      }
    },
  };
  return a;
}
// Satu "HP": database + folder aplikasi + penyimpanan kecil. HP lain = objek lain (skenario B)
function makePhone(name) {
  const root = path.join(base, name);
  mkdirSync(root, { recursive: true });
  return { root: slash(root), live: makeAdapter(new DatabaseSync(path.join(root, 'cuanku.db'))), kv: new Map(), installationId: `hp-${name}`, shared: [] };
}
let phone = makePhone('hp-1');

// --- Tiruan expo-file-system dengan folder sungguhan ---------------------------------------------------------------
const join = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/').replace(/\/+/g, '/');
class Directory {
  constructor(...parts) {
    this.uri = join(parts);
  }
  get exists() {
    return existsSync(this.uri) && statSync(this.uri).isDirectory();
  }
  get name() {
    return path.basename(this.uri);
  }
  create() {
    mkdirSync(this.uri, { recursive: true });
  }
  list() {
    return readdirSync(this.uri).map((n) => (statSync(path.join(this.uri, n)).isDirectory() ? new Directory(this, n) : new File(this, n)));
  }
  delete() {
    rmSync(this.uri, { recursive: true, force: true });
  }
}
class File {
  constructor(...parts) {
    this.uri = join(parts);
  }
  get exists() {
    return existsSync(this.uri) && statSync(this.uri).isFile();
  }
  get name() {
    return path.basename(this.uri);
  }
  // Ukuran file seperti expo-file-system (cadangan memeriksa ukuran setelah ditulis, Log Q-450); null bila tidak ada
  get size() {
    return this.exists ? statSync(this.uri).size : null;
  }
  create() {
    writeFileSync(this.uri, Buffer.alloc(0));
  }
  // Async seperti expo-file-system SDK 58 (menulis setelah jeda): kode yang lupa `await` sebelum memindah/memakai file langsung
  // gagal di uji ini (penyebab cadangan pengaman 0 byte, Log Q-450). Path diambil saat dipanggil, seperti di HP
  async write(bytes) {
    const target = this.uri;
    const data = Buffer.from(bytes);
    // Simulasi penulisan terputus (Log Q-450): hanya separuh isi yang sampai ke penyimpanan
    const part = File.truncateNextWrite ? data.subarray(0, data.length >> 1) : data;
    File.truncateNextWrite = false;
    await new Promise((resolve) => setTimeout(resolve, 5));
    writeFileSync(target, part);
  }
  writeSync(bytes) {
    writeFileSync(this.uri, Buffer.from(bytes));
  }
  async bytes() {
    return new Uint8Array(readFileSync(this.uri));
  }
  delete() {
    rmSync(this.uri, { force: true });
  }
  moveSync(dest) {
    renameSync(this.uri, dest.uri);
  }
}
const Paths = {
  get document() {
    return new Directory(`${phone.root}/document`);
  },
  get cache() {
    return new Directory(`${phone.root}/cache`);
  },
  availableDiskSpace: 10e9,
};

const mocks = {
  'expo-crypto': { randomUUID },
  'expo-file-system': { File, Directory, Paths },
  'expo-sharing': { shareAsync: async (uri) => phone.shared.push(uri) },
  'expo-image-picker': {},
  'expo-image-manipulator': { ImageManipulator: {}, SaveFormat: { WEBP: 'webp' } },
  'expo-sqlite': {
    openDatabaseSync: () => phone.live,
    deserializeDatabaseSync: (bytes) => {
      const f = tmpFile();
      writeFileSync(f, Buffer.from(bytes));
      return makeAdapter(new DatabaseSync(f));
    },
    // Versi async (Log Q-446): di HP dikerjakan di thread native; di sini cukup hasil yang sama
    deserializeDatabaseAsync: async (bytes) => {
      const f = tmpFile();
      writeFileSync(f, Buffer.from(bytes));
      return makeAdapter(new DatabaseSync(f));
    },
    // Ganti seluruh isi database tujuan dengan isi sumber (setara backup API SQLite ke koneksi yang sedang terbuka)
    backupDatabaseAsync: async ({ sourceDatabase, destDatabase }) => {
      const f = tmpFile();
      await backup(sourceDatabase.db, f);
      destDatabase.swap(new DatabaseSync(f));
    },
  },
  'expo-sqlite/kv-store': {
    __esModule: true,
    default: {
      getItemSync: (k) => (phone.kv.has(k) ? phone.kv.get(k) : null),
      setItemSync: (k, v) => phone.kv.set(k, v),
      removeItemSync: (k) => phone.kv.delete(k),
      getAllKeysSync: () => [...phone.kv.keys()],
    },
  },
};
globalThis.__MIG_LIMIT = undefined;

// --- Pemuat TypeScript + alias '@/' (sama dengan migrasi-check) ----------------------------------------------------
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request in mocks) return request;
  if (request === '@/sync/perangkat') return 'mock:cms';
  if (request.startsWith('@/')) request = path.join(src, request.slice(2));
  if (request.startsWith('.') || path.isAbsolute(request)) {
    const b = path.isAbsolute(request) ? request : path.resolve(path.dirname(parent.filename), request);
    for (const ext of ['.ts', '.tsx', '/index.ts']) {
      try {
        readFileSync(b + ext);
        return b + ext;
      } catch {
        /* coba berikutnya */
      }
    }
  }
  return origResolve.call(this, request, parent, ...rest);
};
const origLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  if (request in mocks) return mocks[request];
  if (request === '@/sync/perangkat') return { installationId: () => phone.installationId };
  return origLoad.call(this, request, parent, ...rest);
};
Module._extensions['.ts'] = (mod, filename) => {
  let code = readFileSync(filename, 'utf8');
  if (filename.endsWith(`db${path.sep}database.ts`)) code = code.replace('let db: SQLite.SQLiteDatabase | null = null;', 'if (globalThis.__MIG_LIMIT !== undefined) MIGRATIONS.length = globalThis.__MIG_LIMIT;\nlet db: SQLite.SQLiteDatabase | null = null;');
  const out = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: filename });
  mod._compile(out.outputText, filename);
};
const fresh = () => {
  for (const k of Object.keys(require.cache)) if (k.startsWith(src)) delete require.cache[k];
};
const load = (rel) => require(path.join(src, rel));
// Sejak refactor 11/12/2026 kategori dan stok punya file sendiri (db/kategori.ts, db/stok.ts)
const loadProducts = () => ({ ...load('db/produk.ts'), ...load('db/kategori.ts'), ...load('db/stok.ts') });

// --- Alat periksa ----------------------------------------------------------------------------------------------------
let okCount = 0;
const fails = [];
const ok = (label, cond, extra = '') => (cond ? okCount++ : fails.push(`${label}${extra ? ` (${extra})` : ''}`));
const tables = () => phone.live.getAllSync("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r.name);
// Isi setiap tabel (urut rowid / kunci utama), dengan kolom yang dikecualikan (mis. alamat foto yang memang berubah di HP baru)
const snapshot = (skip = {}) =>
  Object.fromEntries(
    tables().map((t) => [
      t,
      // Tabel WITHOUT ROWID (ringkasan Uang Masuk per jam, migrasi 19, Log Q-439) diurutkan per kunci utamanya
      phone.live.getAllSync(`SELECT * FROM ${t} ORDER BY ${t === 'cash_in_hourly' ? 'hour, method, kind' : 'rowid'}`).map((r) => {
        const row = { ...r };
        for (const c of skip[t] ?? []) delete row[c];
        return row;
      }),
    ]),
  );
const diffTables = (a, b) => Object.keys({ ...a, ...b }).filter((t) => JSON.stringify(a[t]) !== JSON.stringify(b[t]));
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const backedSettings = () => Object.fromEntries([...phone.kv].filter(([k]) => k.startsWith('setting.') || k === 'printer.kertas' || k === 'printer.kecepatan').sort());

// ====================================================================================================================
// A. HP yang sama
fresh();
load('db/database.ts').getDb();
const produk = loadProducts();
const cat = produk.listCategories()[0];
const kopi = produk.addProduct({ name: 'Kopi Uji', categoryId: cat.id, unit: 'pcs', price: 2000, stock: 25, minStock: 30, cost: 1750, barcode: '8991' });
const telur = produk.addProduct({ name: 'Telur Uji', categoryId: cat.id, unit: 'kg', price: 30500, stock: 4500, minStock: 0, cost: 26500, barcode: '' });
// Foto produk + foto QRIS sungguhan di folder foto aplikasi
const fotoDir = `${phone.root}/document/foto`;
mkdirSync(fotoDir, { recursive: true });
const fotoKopi = `${fotoDir}/${randomUUID()}.webp`;
const fotoQris = `${fotoDir}/${randomUUID()}.webp`;
writeFileSync(fotoKopi, Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7) % 256)));
writeFileSync(fotoQris, Buffer.from(Array.from({ length: 3000 }, (_, i) => (i * 13) % 256)));
produk.setProductPhoto(kopi.product.id, fotoKopi);
const prefs = load('db/prefs.ts');
prefs.setPref('setting.qris', JSON.stringify({ kind: 'foto', uri: fotoQris }));
prefs.setPref('setting.tampilan', 'modern');
prefs.setPref('setting.getar', 'kuat');
prefs.setPref('setting.nota', JSON.stringify({ name: 'Warung Uji', footer: 'Terima kasih', showSavings: true }));
prefs.setPref('setting.mdr', '0,7');
prefs.setPref('printer.kertas', '58');
prefs.setPref('cms.token', 'token-hp-1');
prefs.setPref('hint.contoh.seen', '1');
const budi = load('db/pelanggan.ts').addCustomer('Budi Uji', '081234567890');
const keranjang = load('db/keranjang.ts');
const transaksi = load('db/transaksi.ts');
const cartOf = (items, extra = {}) => keranjang.saveCart({ items, updatedAt: new Date().toISOString(), ...extra });
cartOf([
  { productId: kopi.product.id, qty: 3, mode: 'sisa' },
  { productId: telur.product.id, qty: 600, mode: 'sisa' },
]);
const tunai = transaksi.saveSale({ method: 'TUNAI', received: 50000 });
cartOf([{ productId: kopi.product.id, qty: 2, mode: 'sisa' }], { customerId: budi.customer.id });
const hutang = transaksi.saveSale({ method: 'HUTANG', paidNow: 1000, paidWith: 'TUNAI' });
load('db/hutang.ts').payDebt(hutang.id, 1000, 'TUNAI');
produk.adjustStock(telur.product.id, { direction: 'tambah', qty: 1000, reason: 'BARANG_MASUK', totalCost: 27000, note: 'dari Toko Makmur' });
const belanja = load('db/belanja.ts');
belanja.addToPlan([{ productId: kopi.product.id, target: 20 }]);
const sesi = belanja.startShopping({ planIds: belanja.listPlan().map((p) => p.id), place: 'Pasar Uji' });
belanja.finishShopping(sesi.sessionId, 'TUNAI');
const today = new Date();
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
load('db/loyalitas.ts').createPeriod('Periode Uji', key(new Date(today.getFullYear(), today.getMonth(), 1)), key(new Date(today.getFullYear() + 1, today.getMonth(), 1)));
load('db/catatan-kas.ts').addCashEntry({ kind: 'KELUAR', category: 'Listrik', amount: 50000, date: null, note: 'Token listrik', account: 'TUNAI' });
ok('A. data contoh tersimpan lewat fungsi aplikasi', tunai.ok && hutang.ok && sesi.ok);
const filled = tables().filter((t) => phone.live.getFirstSync(`SELECT COUNT(*) n FROM ${t}`).n > 0);
const cadangan = load('db/cadangan.ts');
const before = snapshot();
const settingsBefore = backedSettings();
const fotoKopiHash = hash(fotoKopi);
const fotoQrisHash = hash(fotoQris);

const created = await cadangan.createBackup('manual', 'Warung Uji');
ok('A. file cadangan dibuat, daftar isi menyebut 2 foto', created.file.exists && created.manifest.photos.length === 2, JSON.stringify(created.manifest.photos.map((p) => p.bytes)));
// Simpan salinan file (seolah dikirim ke WhatsApp), karena cadangan manual berikutnya mengosongkan folder sementara
const sent = path.join(base, 'dikirim.cuanku');
writeFileSync(sent, readFileSync(created.file.uri));

// Data diubah setelah dicadangkan (seperti pemilik: stok minyak +1, dll.)
produk.adjustStock(kopi.product.id, { direction: 'tambah', qty: 1, reason: 'KOREKSI_STOK', totalCost: 0, note: 'uji' });
phone.live.runSync('DELETE FROM loyalty_periods');
load('db/pelanggan.ts').addCustomer('Siti Baru', '');
rmSync(fotoKopi);
prefs.setPref('setting.tampilan', 'klasik');
prefs.removePref('printer.kertas');
prefs.setPref('setting.harga', '{"rounding":"total"}');
prefs.setPref('cms.token', 'token-hp-1-baru');
cartOf([{ productId: telur.product.id, qty: 100, mode: 'sisa' }]);
const changed = snapshot();
ok('A. data memang berubah sebelum restore', diffTables(before, changed).length > 0);

const opened = await cadangan.openBackup(slash(sent));
ok('A. file cadangan terbaca & lolos pemeriksaan', opened.ok, JSON.stringify(opened));
if (opened.ok) await opened.restore();
const after = snapshot();
const diffA = diffTables(before, after);
ok(`A. SEMUA tabel sama persis dengan saat dicadangkan (${tables().length} tabel, ${filled.length} berisi data)`, diffA.length === 0, diffA.join(', '));
ok('A. foto produk kembali, isinya sama byte per byte', existsSync(fotoKopi) && hash(fotoKopi) === fotoKopiHash);
ok('A. foto QRIS tetap, isinya sama', existsSync(fotoQris) && hash(fotoQris) === fotoQrisHash);
ok('A. pengaturan toko sama persis dengan saat dicadangkan', JSON.stringify(backedSettings()) === JSON.stringify(settingsBefore), JSON.stringify(backedSettings()));
ok('A. aktivasi CMS HP ini tidak ditimpa cadangan', prefs.getPref('cms.token') === 'token-hp-1-baru');
ok('A. keranjang dikosongkan', keranjang.loadCart().items.length === 0);
const kept = cadangan.keptBackups();
ok('A. cadangan pengaman dibuat sebelum restore', kept.some((b) => b.kind === 'pengaman'), JSON.stringify(kept.map((b) => b.kind)));
// Cadangan pengaman mengembalikan keadaan sesaat sebelum restore (salah pilih file)
// Foto Kopi sudah dihapus sebelum restore (lihat atas), jadi cadangan pengaman tidak membawanya: Kopi kembali tanpa foto
// (bukan gambar rusak), selebihnya sama persis
const undo = await cadangan.openKeptBackup(kept.find((b) => b.kind === 'pengaman'));
if (undo.ok) await undo.restore();
const noPhoto = (snap) => ({ ...snap, products: snap.products.map(({ photo_uri: _p, ...r }) => r) });
const diffUndo = diffTables(noPhoto(changed), noPhoto(snapshot()));
ok('A. cadangan pengaman → kembali ke data sebelum restore', undo.ok && diffUndo.length === 0, diffUndo.join(', '));
ok('A. foto yang sudah hilang sebelum restore → produk tanpa foto', phone.live.getFirstSync('SELECT photo_uri u FROM products WHERE id = ?', [kopi.product.id]).u === null);
ok('A. setelah dibatalkan, foto yang dipakai data itu tetap ada', existsSync(fotoQris));

// ====================================================================================================================
// B. Pindah HP / install ulang: HP kosong dengan folder aplikasi lain
phone = makePhone('hp-2');
fresh();
load('db/database.ts').getDb();
const cadangan2 = load('db/cadangan.ts');
const opened2 = await cadangan2.openBackup(slash(sent));
ok('B. HP baru (kosong): file cadangan terbaca', opened2.ok, JSON.stringify(opened2));
if (opened2.ok) await opened2.restore();
const afterB = snapshot({ products: ['photo_uri'] });
const beforeNoPhoto = Object.fromEntries(Object.entries(before).map(([t, rows]) => [t, t === 'products' ? rows.map(({ photo_uri: _p, ...r }) => r) : rows]));
const diffB = diffTables(beforeNoPhoto, afterB);
ok('B. SEMUA tabel sama dengan HP lama (selain alamat foto)', diffB.length === 0, diffB.join(', '));
const kopiUri = phone.live.getFirstSync('SELECT photo_uri u FROM products WHERE id = ?', [kopi.product.id]).u;
ok('B. alamat foto pindah ke folder HP baru, filenya ada & sama', kopiUri?.startsWith(phone.root) && existsSync(kopiUri) && hash(kopiUri) === fotoKopiHash, kopiUri);
const qrisB = JSON.parse(load('db/prefs.ts').getPref('setting.qris') ?? '{}');
ok('B. foto QRIS pindah ke folder HP baru', qrisB.uri?.startsWith(phone.root) && existsSync(qrisB.uri) && hash(qrisB.uri) === fotoQrisHash, qrisB.uri);
// setting.qris diperiksa di atas (alamatnya memang berganti); pengaturan lain sama persis
const withoutQris = ({ 'setting.qris': _q, ...rest }) => JSON.stringify(rest);
ok('B. pengaturan toko ikut, aktivasi CMS tidak ikut', withoutQris(backedSettings()) === withoutQris(settingsBefore) && load('db/prefs.ts').getPref('cms.token') === null, withoutQris(backedSettings()));
ok('B. transaksi baru di HP baru memakai nomor HP baru', load('db/database.ts').stamp().deviceId === 'hp-hp-2');

// ====================================================================================================================
// C. Cadangan dari versi aplikasi lama (database versi 16) → dimigrasi ke versi terbaru
phone = makePhone('hp-lama');
fresh();
globalThis.__MIG_LIMIT = 16;
load('db/database.ts').getDb();
const produkLama = loadProducts();
produkLama.addProduct({ name: 'Gula Lama', categoryId: produkLama.listCategories()[0].id, unit: 'kg', price: 17000, stock: 2000, minStock: 0, cost: 14000, barcode: '' });
const fileLama = await load('db/cadangan.ts').createBackup('manual', null);
ok('C. cadangan versi 16 dibuat', fileLama.manifest.dbVersion === 16);
const sentLama = path.join(base, 'lama.cuanku');
writeFileSync(sentLama, readFileSync(fileLama.file.uri));
phone = makePhone('hp-baru-versi');
fresh();
globalThis.__MIG_LIMIT = undefined;
load('db/database.ts').getDb();
const openedLama = await load('db/cadangan.ts').openBackup(slash(sentLama));
if (openedLama.ok) await openedLama.restore();
const versi = phone.live.getFirstSync('PRAGMA user_version').user_version;
ok('C. cadangan lama dipulihkan & dimigrasi ke versi terbaru', openedLama.ok && versi === 19 && phone.live.getFirstSync("SELECT COUNT(*) n FROM products WHERE name = 'Gula Lama'").n === 1, `versi ${versi}`);

// --- D. Cadangan otomatis: satu per hari, 3 hari, file sementara, riwayat (Log Q-418) ------------------------------------
{
  const cad = load('db/cadangan.ts');
  const riwayat = load('db/riwayat-cadangan.ts');
  const { backupFileName, parseBackupFileName } = load('domain/backup.ts');
  const first = await cad.createBackup('otomatis', 'Toko Uji');
  const dir = path.dirname(first.file.uri);
  const today = new Date();
  const dayAt = (daysAgo, hour) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, hour, 0);
  // Salinan lama palsu: dini hari ini, dan 1–4 hari lalu; plus file sementara sisa penulisan yang terputus
  for (const at of [dayAt(0, 0), dayAt(1, 8), dayAt(2, 8), dayAt(3, 8), dayAt(4, 8)]) writeFileSync(path.join(dir, backupFileName(at, 'otomatis')), 'lama');
  writeFileSync(path.join(dir, `${backupFileName(dayAt(1, 21), 'otomatis')}.sementara`), 'terputus');
  const second = await cad.createBackup('otomatis', 'Toko Uji');
  // Salinan lama dibuang terpisah sesudah tanda malam ditulis (runAutoBackupIfDue, Log Q-542)
  cad.pruneAutoBackups();
  const autos = cad.keptBackups().filter((b) => b.kind === 'otomatis');
  const days = autos.map((b) => new Date(b.createdAt).toDateString());
  ok('D. satu salinan otomatis per hari, 3 hari terbaru', autos.length === 3 && new Set(days).size === 3, autos.map((b) => b.name).join(', '));
  ok('D. salinan hari ini = yang terbaru (yang lebih lama dibuang)', autos[0].name === path.basename(second.file.uri), `${autos[0].name} vs ${second.file.uri}`);
  ok('D. file sementara sisa lama dibuang', !readdirSync(dir).some((n) => n.endsWith('.sementara')), readdirSync(dir).join(', '));
  ok('D. file cadangan terbaru utuh & terbaca', (await cad.openKeptBackup(autos[0])).ok);
  const hp = riwayat.readBackupHistory().filter((r) => r.place === 'hp');
  ok('D. backup otomatis tercatat di riwayat, satu baris hari ini', hp.length === 1 && hp[0].isAuto === true, JSON.stringify(hp));
  ok('D. nama file sementara tidak dikira cadangan', parseBackupFileName(`${backupFileName(today, 'otomatis')}.sementara`) === null);
  // Cadangan yang tertulis tidak utuh (Log Q-450: dua cadangan pengaman rusak di HP pemilik) → gagal, file rusaknya tidak tertinggal
  const before = cad.keptBackups().map((b) => b.name);
  File.truncateNextWrite = true;
  let failed = false;
  try {
    await cad.createBackup('pengaman', null);
  } catch {
    failed = true;
  }
  const added = cad.keptBackups().filter((b) => !before.includes(b.name));
  ok('E. cadangan tertulis tidak utuh → dianggap gagal', failed);
  ok('E. file cadangan yang tidak utuh tidak tertinggal di daftar', added.length === 0, added.map((b) => b.name).join(', '));
  // Cadangan pengaman disimpan 3 terbaru (Log Q-452): 4 pengaman lama + 1 baru → tinggal 3, yang baru ikut tersimpan
  for (const day of [1, 2, 3, 4]) writeFileSync(path.join(dir, `Cuanku-Pengaman-2026-01-0${day}-0900.cuanku`), Buffer.from('lama'));
  const newest = await cad.createBackup('pengaman', null);
  const safety = cad.keptBackups().filter((b) => b.kind === 'pengaman');
  ok('F. cadangan pengaman tinggal 3 terbaru', safety.length === 3, safety.map((b) => b.name).join(', '));
  ok('F. cadangan pengaman yang baru ikut tersimpan', safety.some((b) => b.name === path.basename(newest.file.uri)), safety.map((b) => b.name).join(', '));
}

console.log(fails.length ? fails.map((f) => `GAGAL ${f}`).join('\n') : `SEMUA LOLOS · ${okCount} pemeriksaan backup & restore versi HP (tabel berisi data: ${filled.join(', ')})`);
phone.live.closeSync();
try {
  rmSync(base, { recursive: true, force: true });
} catch {
  // Windows bisa masih mengunci file database sementara; folder sementara dibersihkan sistem
}
process.exit(fails.length ? 1 : 0);

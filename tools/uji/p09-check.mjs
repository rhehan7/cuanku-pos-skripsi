// Uji alur P-08–P-11 Sesuaikan Stok (+ sambungan dari P-06 dan P-07), 2 ukuran × 2 mode.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
// `one` = 393 Klasik saja; `w393` / `w360` = satu ukuran, kedua mode (dijalankan paralel oleh uji.mjs, karena uji ini
// paling lama: ±18 menit bila kedua ukuran berurutan)
const only = process.argv[2] === 'one';
const SIZES = { w393: [[393, 780]], w360: [[360, 800]] };

for (const [w, h] of only ? [[393, 780]] : (SIZES[process.argv[2]] ?? [[393, 780], [360, 800]])) {
  for (const mode of only ? ['klasik'] : ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    // Tekan elemen terlihat yang aria-label-nya sama persis (x) atau diawali `l`, peran apa pun
    const press = (l, x = false) =>
      page.evaluate((l, x) => { const e = [...document.querySelectorAll('[aria-label]')].filter((e) => e.offsetParent !== null || e.getClientRects().length).find((e) => (x ? e.getAttribute('aria-label') === l : (e.getAttribute('aria-label') || '').startsWith(l))); e?.click(); return !!e; }, l, x);
    const keys = async (seq) => {
      for (const k of seq) {
        await press(k, true);
        await sleep(60);
      }
      await press('Tutup keypad', true);
      await sleep(400);
    };
    const typeRupiah = async (field, digits) => {
      await press(field);
      await sleep(300);
      await page.keyboard.type(digits);
      await press('Tutup keypad', true);
      await sleep(400);
    };
    const pick = async (reason) => {
      await press('Alasan');
      await sleep(500);
      await press(reason);
      await sleep(900);
    };
    const typeInto = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l && e.offsetParent !== null), label);
      await hnd.click({ clickCount: 3 });
      await hnd.type(value);
      await sleep(200);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const product = (name) => page.evaluate((n) => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.name === n && !p.archivedAt), name);
    const adjustments = (id) => page.evaluate((id) => JSON.parse(localStorage.getItem('db.stockAdjustments') || '[]').filter((a) => a.productId === id), id);
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(1000);
    const kopi = await product('Kopi ABC Susu');
    const gula = await product('Gula Pasir');
    const indomie = await product('Indomie Goreng');
    ok(`${tag} produk contoh: catatan Stok awal untuk produk berstok (Q-71 g), tidak untuk stok 0`,
      (await adjustments(kopi.id)).map((a) => `${a.reason} ${a.qty}`).join() === 'STOK_AWAL 25' && (await adjustments(indomie.id)).length === 0);

    // 1. Dari Edit Produk: [Sesuaikan Stok] → Barang Masuk pcs → Ringkasan → simpan → kembali, Persediaan terbaru.
    // Edit Produk dibuka lewat aplikasi (Kelola Produk → kartu → Edit Produk) supaya ada halaman sebelumnya untuk dituju
    await open('/p01');
    await press('Kopi ABC Susu');
    await sleep(700);
    await press('Edit Produk', true);
    await sleep(1500);
    await press('Sesuaikan Stok', true);
    await sleep(1200);
    let t = await text();
    ok(`${tag} P-06 [Sesuaikan Stok] → P-09 produk itu`, page.url().includes('/p09') && t.includes('Kopi ABC Susu') && t.includes('Stok saat ini 25 pcs') && t.includes('Ringkasan Perubahan'));
    await layout(`${tag} P-09 awal`);
    if (w === 393) await page.screenshot({ path: `shots/p09-${mode}-awal.png` });
    await press('Jumlah');
    await sleep(300);
    await keys(['5', '0']);
    await pick('Barang Masuk');
    await typeRupiah('Total Biaya Pembelian', '95000');
    t = await text();
    // Harga beli contoh = 85% Harga Jual: Kopi Rp1.700/pcs, nilai 25 × 1.700 = Rp42.500
    ok(`${tag} Ringkasan: stok, nilai, harga modal, harga beli`, ['25 pcs → 75 pcs', 'Rp42.500 → Rp137.500', 'Rp1.700/pcs → Rp1.833/pcs', 'Rp1.700/pcs → Rp1.900/pcs'].every((s) => t.includes(s)), t.match(/Ringkasan[\s\S]*/)?.[0].slice(0, 200).replace(/\n/g, ' | '));
    ok(`${tag} Harga Beli/Satuan = Total Biaya ÷ Jumlah`, /Harga Beli\/Satuan\s*Rp1\.900\/pcs/.test(t));
    // Rp137.500 ÷ 75 pcs = Rp1.833,33 → tampil Rp1.833 + asal pembulatannya (Q-87 no.2, Log Q-334)
    ok(`${tag} Ringkasan: keterangan Harga Modal dibulatkan`, t.includes('Harga Modal dibulatkan dari ±Rp1.833,33/pcs.'));
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Total Biaya'))?.scrollIntoView({ block: 'start' }));
    await sleep(300);
    await layout(`${tag} P-09 Barang Masuk`);
    if (w === 393) await page.screenshot({ path: `shots/p09-${mode}-masuk.png` });
    await press('Sesuaikan Stok', true);
    await sleep(1500);
    t = await text();
    ok(`${tag} simpan → pesan + kembali ke Edit Produk dengan Persediaan baru`, t.includes('Stok berhasil disesuaikan') && page.url().includes('/p06') && t.includes('75 pcs') && t.includes('Rp1.900/pcs') && t.includes('Rp1.833/pcs'));
    ok(`${tag} Edit Produk Persediaan: keterangan Harga Modal dibulatkan`, t.includes('Harga Modal dibulatkan dari ±Rp1.833,33/pcs.'));
    const after = await product('Kopi ABC Susu');
    const adj = (await adjustments(kopi.id)).at(-1);
    ok(`${tag} tersimpan: stok, nilai (mili-rupiah), harga beli + riwayat Barang Masuk dengan Uang Keluar`,
      after.stock === 75 && after.inventoryValue === 137_500_000 && after.lastPurchasePrice === 1900 && adj.reason === 'BARANG_MASUK' && adj.totalCost === 95000 && adj.source === 'MANUAL' && !!adj.cashOutDate);
    // Kembali di Edit Produk tanpa isian lain yang diubah: [Simpan Perubahan] = selesai, keluar dari Edit Produk (pemilik 05/11/2026)
    await press('Simpan Perubahan', true);
    await sleep(1200);
    ok(`${tag} P-06 [Simpan Perubahan] setelah Sesuaikan Stok → tersimpan + kembali ke Kelola Produk`, (await text()).includes('Perubahan stok Kopi ABC Susu sudah tersimpan.') && page.url().includes('/p01'));

    // 1b. Barang Masuk dengan Harga Beli/Satuan di atas Harga Jual (C.5): error di Total Biaya + konfirmasi, tidak tersimpan
    await open(`/p09?id=${kopi.id}`);
    await press('Jumlah');
    await sleep(300);
    await keys(['1', '0']);
    await pick('Barang Masuk');
    await typeRupiah('Total Biaya Pembelian', '25000');
    ok(`${tag} Barang Masuk Rp2.500/pcs > Harga Jual → error`, (await text()).includes('Harga beli Rp2.500/pcs lebih mahal dari harga jual Rp2.000/pcs. Produk ini dijual rugi.'));
    await press('Sesuaikan Stok', true);
    await sleep(600);
    ok(`${tag} simpan → konfirmasi harga beli lebih mahal`, (await text()).includes('Harga beli lebih mahal dari harga jual'));
    await press('Periksa lagi', true);
    await sleep(400);
    ok(`${tag} [Periksa lagi] → tidak tersimpan`, (await product('Kopi ABC Susu')).stock === 75 && page.url().includes('/p09'));
    // 1c. Total Biaya dengan nol kelebihan (Rp250.000 → Rp25.000/pcs, 13× harga beli terakhir Rp1.900) sekaligus di atas
    // Harga Jual → SATU dialog berisi keduanya (digabung 05/11/2026), bukan dua dialog berturut-turut
    await typeRupiah('Total Biaya Pembelian', '0');
    await press('Sesuaikan Stok', true);
    await sleep(600);
    t = await text();
    ok(
      `${tag} harga beli jauh berbeda + di atas Harga Jual → satu dialog gabungan`,
      t.includes('Harga beli berubah jauh') && t.includes('Produk ini dijual rugi.') && t.includes('angkanya benar dan memang sengaja') && !t.includes('Harga beli lebih mahal dari harga jual'),
    );
    await press('Periksa lagi', true);
    await sleep(400);
    ok(`${tag} [Periksa lagi] dialog gabungan → tidak tersimpan`, (await product('Kopi ABC Susu')).stock === 75);

    // 2. Kurang melebihi stok → error; diperbaiki → tersimpan (Harga Modal tetap)
    await open(`/p09?id=${gula.id}`);
    await press('Kurang', true);
    await sleep(300);
    await press('Jumlah');
    await sleep(300);
    await keys(['5']);
    await pick('Barang Rusak');
    await press('Sesuaikan Stok', true);
    await sleep(600);
    t = await text();
    ok(`${tag} Kurang 5 kg dari 4 kg → ditolak dengan alasan`, t.includes('Jumlah melebihi stok saat ini (4 kg).') && page.url().includes('/p09'));
    await press('Jumlah');
    await sleep(300);
    await press('Kosongkan', true);
    await keys(['1']);
    t = await text();
    ok(`${tag} Kurang 1 kg: nilai turun, Harga Modal tetap`, t.includes('4 kg → 3 kg') && t.includes('Rp57.800 → Rp43.350') && /Rp14\.450\/kg\s*\n?\s*Harga Beli/.test(t) === false || (t.includes('4 kg → 3 kg') && t.includes('Rp57.800 → Rp43.350') && !t.includes('Rp14.450/kg →')));
    await press('Sesuaikan Stok', true);
    await sleep(1200);
    ok(`${tag} Kurang tersimpan`, (await product('Gula Pasir')).stock === 3000 && (await adjustments(gula.id)).at(-1)?.reason === 'BARANG_RUSAK');

    // 3. Stok 0 tanpa Harga Modal: Koreksi Stok / Lainnya Tambah nonaktif + dijelaskan; Kurang ditolak
    await open(`/p09?id=${indomie.id}`);
    await press('Alasan');
    await sleep(600);
    t = await text();
    // Pilihan terkunci tetap menampilkan keterangan biasanya; alasannya hanya di catatan bawah saat ditekan (pemilik 03/11/2026)
    const locked = await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].filter((e) => (e.getAttribute('aria-label') || '').includes('Terkunci:')).map((e) => (e.getAttribute('aria-label') || '').split('.')[0]));
    ok(`${tag} stok 0: Koreksi Stok & Lainnya terkunci, keterangan biasa tetap`, locked.join() === 'Koreksi Stok,Lainnya' && t.includes('Hasil hitung ulang: barang ternyata lebih banyak.') && !t.includes('Belum ada Harga Modal karena'), locked.join());
    await layout(`${tag} P-09 sheet alasan (nonaktif)`);
    if (w === 393) await page.screenshot({ path: `shots/p09-${mode}-alasan-nonaktif.png` });
    await press('Koreksi Stok');
    await sleep(400);
    t = await text();
    ok(`${tag} pilihan nonaktif ditekan → dijelaskan di sheet, tidak terpilih`, t.includes('Koreksi Stok belum bisa dipilih. Belum ada Harga Modal karena stok saat ini 0, jadi gunakan Barang Masuk atau Pemberian Sampel.'));
    await press('Pemberian Sampel');
    await sleep(500);
    await press('Jumlah');
    await sleep(300);
    await keys(['3']);
    t = await text();
    ok(`${tag} Pemberian Sampel tanpa Harga Beli → dasar Rp1`, t.includes('0 pcs → 3 pcs') && t.includes('Rp0 → Rp3') && t.includes('— → Rp1/pcs'));
    // Stok 0: pilihan Kurang terkunci sejak awal (pemilik 03/11/2026); ditekan → dijelaskan, Jenis tetap Tambah.
    // Keterangan di bawahnya dihapus saat diet teks Klasik (11/11/2026): alasannya cukup saat ditekan
    ok(`${tag} stok 0: tanpa keterangan "Kurang terkunci" di bawah pilihan`, !(await text()).includes('Kurang terkunci karena stok saat ini 0.'));
    await press('Kurang', true);
    await sleep(400);
    const tambahOn = await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].find((e) => e.getAttribute('aria-label') === 'Tambah')?.getAttribute('aria-checked'));
    ok(`${tag} stok 0, Kurang ditekan → dijelaskan, tetap Tambah`, (await text()).includes('Stok saat ini 0, jadi tidak ada yang bisa dikurangi.') && !(await text()).includes('Gunakan Tambah') && tambahOn === 'true');

    // 3a. Keypad tertutup saat kontrol lain ditekan (pemilik 03/11/2026): Jumlah → keypad, lalu Alasan / Jenis
    await open(`/p09?id=${kopi.id}`);
    // Keypad terbuka = tombol angka "7" terlihat di layar (tombol [Tutup] keypad berlabel sama dengan tombol tutup lembar
    // pilihan sejak 19/11/2026, Log Q-322, dan keypad yang tertutup tetap ada di luar layar)
    const inView = '(e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && e.getClientRects().length > 0; }';
    const keypadOpen = () => page.evaluate((inView) => [...document.querySelectorAll('[role=button]')].some((e) => e.getAttribute('aria-label') === '7' && eval(inView)(e)), inView);
    await press('Jumlah');
    await sleep(500);
    const opened = await keypadOpen();
    await press('Alasan');
    await sleep(700);
    ok(`${tag} keypad tertutup saat kolom Alasan ditekan`, opened && !(await keypadOpen()));
    // Tutup lembar Alasan: tombol [Tutup] yang terlihat di layar
    await page.evaluate((inView) => [...document.querySelectorAll('[aria-label="Tutup"]')].filter(eval(inView)).at(-1)?.click(), inView);
    await sleep(500);
    await press('Jumlah');
    await sleep(500);
    await press('Kurang', true);
    await sleep(500);
    ok(`${tag} keypad tertutup saat Jenis ditekan`, !(await keypadOpen()));

    // 3b. Ganti Jenis → Alasan dan Total Biaya dikosongkan, Jumlah tetap (pemilik 03/11/2026)
    await open(`/p09?id=${kopi.id}`);
    await press('Jumlah');
    await sleep(300);
    await keys(['2']);
    await pick('Barang Masuk');
    await typeRupiah('Total Biaya Pembelian', '3000');
    await press('Kurang', true);
    await sleep(400);
    t = await text();
    ok(`${tag} ganti Jenis → Alasan kosong, Total Biaya hilang, Jumlah tetap`, t.includes('Pilih alasan') && !t.includes('Total Biaya Pembelian') && (await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith('Jumlah: 2')))));
    await press('Tambah', true);
    await sleep(300);
    await pick('Barang Masuk');
    ok(`${tag} kembali ke Tambah: Total Biaya mulai dari kosong`, (await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].some((e) => e.getAttribute('aria-label') === 'Total Biaya Pembelian: Rp0'))));

    // 4. Lainnya wajib keterangan; Kembali dengan isian → konfirmasi
    await open(`/p06?id=${kopi.id}`);
    await press('Sesuaikan Stok', true);
    await sleep(1200);
    await press('Jumlah');
    await sleep(300);
    await keys(['1']);
    await pick('Lainnya');
    await press('Sesuaikan Stok', true);
    await sleep(600);
    ok(`${tag} Lainnya tanpa keterangan → ditolak`, (await text()).includes('Isi keterangan untuk alasan Lainnya.'));
    await press('Kembali', true);
    await sleep(600);
    ok(`${tag} Kembali dengan isian → konfirmasi keluar`, (await text()).includes('belum disimpan') && page.url().includes('/p09'));
    await press('Lanjut isi', true);
    await sleep(500);
    await typeInto('Keterangan', 'Ditemukan di gudang');
    await press('Sesuaikan Stok', true);
    await sleep(1200);
    const lain = (await adjustments(kopi.id)).at(-1);
    ok(`${tag} Lainnya + keterangan → tersimpan`, lain?.reason === 'LAINNYA' && lain.note === 'Ditemukan di gudang' && (await product('Kopi ABC Susu')).stock === 76);

    // 5. P-08 Dialog Input Data (belanja contoh) → mode Riwayat (P-10)
    await open('/p09?contoh=1');
    t = await text();
    ok(`${tag} P-08: dialog Input Data dengan 2 belanja + Input manual`, t.includes('Input Data') && (t.match(/Riwayat belanja \d\d \w{3}/g) || []).length === 2 && t.includes('Input manual'));
    await press('Lanjutkan', true);
    await sleep(400);
    ok(`${tag} P-08: Lanjutkan nonaktif sebelum memilih + alasannya`, t.includes('Pilih salah satu dulu.') && (await text()).includes('Input Data') && !(await text()).includes('Dari: Belanja'));
    await layout(`${tag} P-08 dialog`);
    if (w === 393) await page.screenshot({ path: `shots/p08-${mode}.png` });
    await press('Riwayat belanja');
    await sleep(300);
    await press('Lanjutkan', true);
    await sleep(600);
    t = await text();
    ok(`${tag} P-10: mode Riwayat, data terkunci, Ringkasan terisi`, t.includes('Dari: Belanja') && t.includes('Barang Masuk') && t.includes('Rp95.000') && t.includes('48 pcs → 98 pcs') && !(await press('Jenis Penyesuaian')) === false);
    await press('Jumlah: 50 pcs, terkunci', true);
    await sleep(400);
    ok(`${tag} P-10: isian terkunci ditekan → dijelaskan`, (await text()).includes('Data dari Riwayat Belanja tidak bisa diubah di sini.'));
    await layout(`${tag} P-10 mode Riwayat`);
    if (w === 393) await page.screenshot({ path: `shots/p10-${mode}.png` });
    await press('Sesuaikan Stok', true);
    await sleep(800);
    ok(`${tag} P-10 contoh: simpan dijelaskan, stok tidak berubah`, (await text()).includes('Contoh saja: belanja ini contoh') && (await product('Air Mineral 600 ml')).stock === 48);
    // Dari daftar Pratinjau (ada halaman sebelumnya): [Batal] kembali ke daftar
    await open('/');
    await press('Dialog Input Data');
    await sleep(1500);
    await press('Batal', true);
    await sleep(900);
    ok(`${tag} P-08 [Batal] → kembali`, !page.url().includes('/p09') && (await text()).includes('Pratinjau desain'));

    // 6. P-11 dialog belanja yang sama (Log Q-77 b): tidak ada dialog saat memilih Barang Masuk; ditanyakan saat simpan
    //    bila Jumlah sama dengan belanja tertunda (contoh: 50 pcs dan 24 pcs)
    const isiMasuk = async (qty, cost) => {
      await open('/p09?contoh=1&manual=1');
      await pick('Barang Masuk');
      await press('Jumlah');
      await sleep(300);
      await keys(qty.split(''));
      await typeRupiah('Total Biaya Pembelian', cost);
    };
    await isiMasuk('50', '95000');
    ok(`${tag} P-11: memilih Barang Masuk tidak memunculkan dialog lagi`, !(await text()).includes('Ada Riwayat Belanja yang Belum'));
    await press('Sesuaikan Stok', true);
    await sleep(800);
    t = await text();
    ok(`${tag} P-11: Jumlah sama → "Sama dengan Belanja …?" + isian dan data belanja`, /Sama dengan Belanja \d\d \w{3}\?/.test(t) && t.includes('Isian: 50 pcs · Rp95.000') && t.includes('Ya, Belanja Ini') && t.includes('Bukan, Pembelian Lain'));
    await layout(`${tag} P-11 dialog belanja sama`);
    if (w === 393) await page.screenshot({ path: `shots/p11-${mode}.png` });
    await page.keyboard.press('Escape');
    await sleep(600);
    ok(`${tag} P-11: tutup dialog (kembali HP) → tidak menyimpan`, !(await text()).includes('Sama dengan Belanja') && page.url().includes('/p09') && (await product('Air Mineral 600 ml')).stock === 48);
    await press('Sesuaikan Stok', true);
    await sleep(800);
    await press('Ya, Belanja Ini', true);
    await sleep(800);
    ok(`${tag} P-11 [Ya, Belanja Ini] (belanja contoh) → dijelaskan, stok tetap`, (await text()).includes('Contoh saja: belanja ini contoh') && (await product('Air Mineral 600 ml')).stock === 48);
    await press('Sesuaikan Stok', true);
    await sleep(800);
    await press('Bukan, Pembelian Lain', true);
    await sleep(1200);
    const airAdj = (await adjustments((await product('Air Mineral 600 ml')).id)).at(-1);
    ok(`${tag} P-11 [Bukan, Pembelian Lain] → tersimpan sebagai input manual`, (await product('Air Mineral 600 ml')).stock === 98 && airAdj?.source === 'MANUAL' && airAdj.reason === 'BARANG_MASUK');
    await isiMasuk('30', '57000');
    await press('Sesuaikan Stok', true);
    await sleep(1200);
    ok(`${tag} P-11: Jumlah tidak sama → langsung tersimpan tanpa dialog`, !(await text()).includes('Sama dengan Belanja') && (await product('Air Mineral 600 ml')).stock === 128);

    // 7. P-07: [Buka Sesuaikan Stok] membuka P-09 produk itu
    await open('/p01');
    await press('Kopi ABC Susu, ');
    await sleep(600);
    await press('Hapus Produk', true);
    await sleep(700);
    await press('Buka Sesuaikan Stok', true);
    await sleep(1200);
    t = await text();
    ok(`${tag} P-07 [Buka Sesuaikan Stok] → P-09 Kopi`, page.url().includes('/p09') && t.includes('Kopi ABC Susu') && t.includes('Stok saat ini 76 pcs'));
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();

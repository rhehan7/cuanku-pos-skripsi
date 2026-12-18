// Uji alur Rencana Belanja R-01–R-04 (Fitur 4, Log Q-206–Q-220), 2 ukuran × 2 mode (`one` = 393 saja). Data sendiri:
// produk contoh di HP pratinjau. Alur: Stok Menipis → Rencana (Target Minimum Disarankan) → Ubah Target → Mulai Belanja →
// Ubah Belanja (otomatis sampai manual) → Tidak dapat → Selesaikan → Riwayat → Sesuaikan Stok satu produk (lalu dibuka
// lagi: tidak bisa ganda) → Masukkan semua ke stok → semua sudah masuk; produk tidak didapat kembali ke Rencana.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const one = process.argv[2] === 'one';

for (const [w, h] of one ? [[393, 780]] : [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const norm = (s) => s.replace(/\u2060/g, '').replace(/\u00A0/g, ' ');
    const text = () => page.evaluate(() => document.body.innerText).then(norm);
    const has = async (s) => (await text()).includes(s);
    // Tekan elemen berlabel persis / berawalan `l` yang terlihat (yang terakhir: halaman di atas tumpukan)
    const press = (l, exact = false) =>
      page.evaluate(
        (l, exact) => {
          const all = [...document.querySelectorAll('[aria-label]')].filter((e) => {
            const a = (e.getAttribute('aria-label') || '').replace(/\u2060/g, '');
            return e.getClientRects().length && (exact ? a === l : a.startsWith(l));
          });
          all.at(-1)?.click();
          return all.length > 0;
        },
        l,
        exact,
      );
    const keys = async (...ks) => {
      for (const k of ks) {
        await press(k, true);
        await sleep(90);
      }
      await sleep(300);
    };
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const store = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), k);

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);

    // 1. Stok Menipis → Rencana (pintu A): Target = Minimum Disarankan 2 × min − stok (Log Q-206)
    await open('/p01?tab=menipis');
    await press('Pilih semua');
    await sleep(300);
    await press('Masukkan ke Rencana Belanja');
    await sleep(800);
    const plan = (await store('db.shoppingPlan')).filter((r) => !r.archivedAt);
    const products = await store('db.products');
    const kopi = products.find((p) => p.name === 'Kopi Kapal Api Mix');
    ok(`${tag} Stok Menipis → Rencana: toast + Target Minimum Disarankan (Kopi 2×10−3 = 17)`, (await has('produk dimasukkan ke Rencana Belanja.')) && plan.length >= 3 && plan.find((r) => r.productId === kopi.id)?.target === 17);
    ok(`${tag} Stok Menipis: label "Sudah ada di Rencana"`, await has('Sudah ada di Rencana'));

    // 2. R-01: kartu + Estimasi Total + [Mulai Belanja]; [Ubah] → R-02 → Target 20 → kembali
    await open('/r01');
    ok(`${tag} R-01: kartu Target + Estimasi biaya, Estimasi Total, Mulai Belanja`, (await has('Target: 17 pcs')) && (await has('Estimasi Total Belanja')) && (await has('Mulai Belanja')));
    await layout(`${tag} R-01`);
    await press('Ubah Target Kopi Kapal Api Mix');
    await sleep(1200);
    ok(`${tag} R-02 Edit: info produk + Minimum Disarankan`, (await has('Edit Rencana Belanja')) && (await has('Minimum Disarankan')) && (await has('Harga Beli Terakhir')));
    await layout(`${tag} R-02`);
    await press('Target');
    await sleep(400);
    await keys('2', '0', 'Tutup keypad');
    await press('Simpan', true);
    await sleep(1200);
    ok(`${tag} R-02 simpan → kembali ke R-01, Target 20`, page.url().includes('/r01') && (await has('Target: 20 pcs')));
    // Perkiraan Harga Beli (Log Q-225): Indomie belum punya harga beli → kolom muncul, estimasi "(perkiraan)"
    ok(`${tag} R-01: produk tanpa harga beli "—" + ajakan isi perkiraan`, (await has('Estimasi biaya: —')) && (await has('Isi perkiraannya lewat Ubah.')));
    await press('Ubah Target Indomie Goreng');
    await sleep(1200);
    ok(`${tag} R-02: kolom Perkiraan Harga Beli untuk produk tanpa harga beli`, await has('Perkiraan Harga Beli'));
    await press('Perkiraan Harga Beli');
    await sleep(400);
    await keys('3', '0', '0', '0', 'Tutup keypad');
    ok(`${tag} R-02: Estimasi Biaya dari perkiraan (40 × Rp3.000)`, await has('Rp120.000 (perkiraan)'));
    await layout(`${tag} R-02 perkiraan`);
    await press('Simpan', true);
    await sleep(1200);
    ok(`${tag} R-01: kartu "(perkiraan)", ikut Estimasi Total`, (await has('Estimasi biaya: Rp120.000 (perkiraan)')) && !(await has('Isi perkiraannya lewat Ubah.')));
    // Tab (Log Q-224): label berangka, tab Rencana aktif
    ok(`${tag} tab [Rencana (n) | Sedang Belanja | Riwayat]`, (await page.evaluate((s) => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith(s)), "Rencana, ")) && (await has('Sedang Belanja')) && (await has('Riwayat')));
    // [Hapus] tanpa dialog (Log Q-207)
    await press('Hapus Sabun Cuci Piring 400 ml dari Rencana');
    await sleep(600);
    const sabun = products.find((p) => p.name === 'Sabun Cuci Piring 400 ml');
    ok(`${tag} [Hapus] langsung + toast, keluar dari Rencana`, (await has('dihapus dari Rencana Belanja.')) && !(await store('db.shoppingPlan')).some((r) => !r.archivedAt && r.productId === sabun.id));

    // R-02 Tambah (pemilik 14/11/2026): badge stok di Pilih Produk, produk bergembok menjelaskan alasannya di bagian bawah
    // sheet yang terlihat, dan Kembali dengan isian belum disimpan memunculkan dialog (sebelumnya tidak bisa kembali).
    // Sejak 20/11/2026 [+ Tambah] membuka daftar Pilih produk (Log Q-328, diuji q328-check); kolom Produk di R-02 tetap ada
    // sebagai pembanding UAT, jadi dibuka dari halaman Pembanding UAT seperti saat UAT (ada halaman asal untuk Kembali)
    await open('/uat');
    await press('Pembanding A: kolom Produk di halaman isian');
    await sleep(1500);
    await press('Produk');
    await sleep(700);
    ok(`${tag} Pilih Produk: badge Menipis / Habis`, (await has('Menipis')) || (await has('Habis')));
    await press('Kopi Kapal Api Mix');
    await sleep(500);
    const whyVisible = await page.evaluate(() => {
      const el = [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && (d.innerText || '').replace(/⁠/g, '').startsWith('Kopi Kapal Api Mix sudah ada di Rencana Belanja.'));
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    });
    ok(`${tag} produk bergembok ditekan → alasan terlihat di layar`, whyVisible);
    await layout(`${tag} R-02 Pilih Produk`);
    // Berawalan "… Stok": pilihan di sheet, bukan toast "Sabun … dihapus" yang mungkin masih tampil
    await press('Sabun Cuci Piring 400 ml. Stok');
    await sleep(700);
    ok(`${tag} R-02: Sabun terpilih`, await has('Stok Saat Ini'));
    await layout(`${tag} R-02 Tambah`);
    await press('Kembali', true);
    await sleep(600);
    ok(`${tag} R-02 Kembali dengan isian → dialog "Keluar tanpa menyimpan?"`, await has('Keluar tanpa menyimpan?'));
    await press('Keluar', true);
    await sleep(1000);
    // R-02 dibuka dari Pembanding UAT, jadi [Keluar] kembali ke sana; lalu Rencana dibuka lagi
    ok(`${tag} [Keluar] → keluar dari isian, Sabun tidak ditambahkan`, !page.url().includes('/r02') && !(await store('db.shoppingPlan')).some((r) => !r.archivedAt && r.productId === sabun.id), page.url());
    await open('/r01?tab=rencana');

    // 3. Mulai Belanja (halaman pilih produk + tempat, pratinjau Log Q-230) → R-03; Ubah Belanja: Didapat ikut Target
    await press('Mulai Belanja', true);
    await sleep(1200);
    ok(`${tag} [Mulai Belanja] → halaman Mulai Belanja: tempat + produk tercentang`, page.url().includes('/r05-mulai') && (await has('Produk yang dibeli kali ini')) && (await has('Tempat belanja (tidak wajib)')));
    await layout(`${tag} Mulai Belanja`);
    // Semua centang dihapus → [Mulai Belanja] menjelaskan alasannya; lalu dicentang lagi
    const checks = await page.$$('[role=checkbox]');
    for (const c of checks) await c.click();
    await sleep(300);
    await press('Mulai Belanja', true);
    await sleep(500);
    ok(`${tag} tanpa produk dicentang → dijelaskan, tidak dimulai`, (await has('Centang minimal satu produk yang dibeli kali ini.')) && page.url().includes('/r05-mulai'));
    for (const c of checks) await c.click();
    await sleep(300);
    // Kolom Tempat belanja = satu-satunya kolom teks yang terlihat di halaman ini
    const placeInput = (await page.$$('input')).at(-1);
    await placeInput.click();
    await placeInput.type('  Pasar   Induk ');
    await press('Mulai Belanja', true);
    await sleep(1500);
    ok(`${tag} Tempat belanja tersimpan rapi`, (await store('db.shoppingSessions')).some((s) => s.status === 'SEDANG' && s.place === 'Pasar Induk'));
    ok(`${tag} Mulai Belanja → Sedang Belanja, tempat belanja tampil`, page.url().includes('tab=sedang') && (await has('Didapat ')) && (await page.evaluate((s) => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith(s)), "Sedang Belanja, ")) && (await has('Total Belanja')) && (await has('Pasar Induk')));
    await layout(`${tag} R-03`);
    await press('Edit Kopi Kapal Api Mix');
    await sleep(1200);
    await press('Target');
    await sleep(400);
    await keys('2', '5', 'Tutup keypad');
    const fields = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).filter((a) => /^(Target|Didapat):/.test(a)));
    ok(`${tag} Ubah Belanja: Target 25 → Didapat ikut 25`, fields.includes('Target: 25 pcs') && fields.includes('Didapat: 25 pcs'), fields.join(' | '));
    await layout(`${tag} Ubah Belanja`);
    await press('Simpan', true);
    await sleep(1200);
    // [Tidak dapat] Telur Ayam → kartu abu-abu + [Jadi dapat]
    await press('Tidak dapat Telur Ayam');
    await sleep(600);
    ok(`${tag} [Tidak dapat] → "Tidak didapat" + [Jadi dapat]`, (await has('Tidak didapat')) && (await has('Jadi dapat')));
    // Perkiraan mengisi Total Biaya awal, tanpa tanda khusus: semua Total Biaya di Sedang Belanja memang perkiraan sampai
    // disesuaikan dengan nota (pemilik 20/11/2026, Log Q-324)
    ok(`${tag} Indomie: Total Biaya awal dari perkiraan (40 × Rp3.000)`, (await has('Total Biaya Rp120.000')) && !(await has('— (isi lewat Edit)')));
    await press('Selesaikan Belanja', true);
    await sleep(600);
    ok(`${tag} dialog Selesaikan: banyak produk, Total Biaya, langkah berikutnya`, (await has('Selesaikan belanja?')) && (await has('Stok belum bertambah')) && (await has('kembali ke Rencana Belanja')));
    await press('Selesaikan', true);
    await sleep(1500);
    ok(`${tag} pesan selesai: hasil + langkah berikutnya (Q-223 c)`, (await has('Belanja selesai: ')) && (await has('Selanjutnya, masukkan ke stok.')));

    // 4. R-04 Riwayat: pita kegiatan + Masukkan semua; Sesuaikan Stok satu produk lalu dibuka lagi → tidak ganda
    ok(`${tag} Selesaikan → Riwayat Belanja (pita kegiatan bertempat Pasar Induk, Masukkan semua)`, page.url().includes('tab=riwayat') && (await has('Pasar Induk · ')) && (await has('Masukkan semua ke stok')) && (await page.evaluate((s) => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith(s)), "Riwayat, ")));
    await layout(`${tag} R-04`);
    // Stok Tidak Cukup saat menjual Kopi: satu belanja belum masuk stok → tombol langsung ke mode Riwayat (Log Q-223 f)
    await open(`/t03?id=${kopi.id}`);
    await keys('9', '9', '9');
    await press('Tambah ke Keranjang');
    await sleep(700);
    ok(`${tag} Stok Tidak Cukup menyebut belanja + [Masukkan belanja … ke stok]`, (await has('dari belanja')) && (await has('Masukkan belanja ')));
    await layout(`${tag} T-04 belanja`);
    await press('Masukkan belanja ');
    await sleep(1500);
    ok(`${tag} → Sesuaikan Stok mode Riwayat untuk belanja itu`, page.url().includes('/p09') && page.url().includes('belanja=') && (await has('Dari: Belanja')));
    // Pertanyaan pemilik 12/11: Kembali tanpa simpan → Isi Jumlah lagi, stok tidak berubah; simpan → kembali ke Isi Jumlah
    // dengan stok baru, dan belanja itu tidak ditawarkan lagi (Gula Pasir: stok 4 kg + Didapat 16 kg)
    const gula = products.find((p) => p.name === 'Gula Pasir');
    await open(`/t03?id=${gula.id}`);
    await keys('9', '9');
    await press('Tambah ke Keranjang');
    await sleep(700);
    await press('Masukkan belanja ');
    await sleep(1500);
    await press('Kembali', true);
    await sleep(1200);
    const gulaStill = (await store('db.products')).find((p) => p.id === gula.id);
    ok(`${tag} Sesuaikan Stok → Kembali: ke Isi Jumlah, isian tetap, stok tidak berubah`, page.url().includes('/t03') && (await has('99')) && gulaStill.stock === gula.stock, page.url());
    await press('Tambah ke Keranjang');
    await sleep(700);
    await press('Masukkan belanja ');
    await sleep(1500);
    await press('Sesuaikan Stok', true);
    await sleep(1500);
    const gulaAfter = (await store('db.products')).find((p) => p.id === gula.id);
    ok(`${tag} simpan → kembali ke Isi Jumlah, stok 4 → 20 kg tampil`, page.url().includes('/t03') && gulaAfter.stock === gula.stock + 16000 && (await has('Stok 20 kg')), `${page.url()} ${gulaAfter.stock}`);
    await press('Tambah ke Keranjang');
    await sleep(700);
    ok(`${tag} belanja yang sudah masuk stok tidak ditawarkan lagi`, (await has('Stok Tidak Cukup')) && !(await has('Masukkan belanja ')) && (await has('Sesuaikan Stok')));
    await press('Tutup', true);
    await sleep(400);
    await open('/r01?tab=riwayat');
    await press('Masukkan ke stok Kopi Kapal Api Mix');
    await sleep(1500);
    const p10 = page.url();
    ok(`${tag} [Masukkan ke stok] → P-10 mode Riwayat (data terkunci)`, p10.includes('/p09') && p10.includes('belanja=') && (await has('Dari: Belanja')));
    await press('Sesuaikan Stok', true);
    await sleep(1500);
    const kopiAfter = (await store('db.products')).find((p) => p.id === kopi.id);
    ok(`${tag} Kopi masuk stok 3 → 28 pcs, kembali ke Riwayat`, page.url().includes('tab=riwayat') && kopiAfter.stock === 28);
    await page.goto(p10, { waitUntil: 'networkidle0' });
    await sleep(1200);
    ok(`${tag} dibuka lagi → dijelaskan sudah masuk stok, tidak mode Riwayat`, (await has('sudah masuk stok atau sudah berubah')) && !(await has('Dari: Belanja')));
    await open('/r01?tab=riwayat');
    await press('Masukkan semua ke stok');
    await sleep(1500);
    ok(`${tag} pratinjau Masukkan ke Stok: Stok & Harga Modal sebelum → sesudah`, page.url().includes('/r04-stok') && (await has('Stok')) && (await has('Harga Modal')) && (await has(' → ')));
    await layout(`${tag} Masukkan ke Stok`);
    const n = (await text()).match(/Masukkan (\d+) produk ke stok/)?.[1];
    await press(`Masukkan ${n} produk ke stok`, true);
    await sleep(600);
    await press('Masukkan', true);
    await sleep(1500);
    const after = await text();
    // Indomie tanpa harga beli tetapi ber-perkiraan → Total Biaya dari perkiraan, ikut masuk stok (Log Q-324)
    const indomieId = products.find((p) => p.name === 'Indomie Goreng')?.id;
    const indomieIn = (await store('db.stockAdjustments')).find((a) => a.shoppingItemId && a.productId === indomieId && a.status !== 'DIBATALKAN');
    ok(`${tag} Masukkan semua → tersimpan; Indomie masuk stok dengan Total Biaya perkiraan`, after.includes(`${n} produk dimasukkan ke stok.`) && indomieIn?.totalCost > 0, after.slice(0, 160).split('\n').join(' / '));
    const adj = (await store('db.stockAdjustments')).filter((a) => a.shoppingItemId && a.status !== 'DIBATALKAN');
    ok(`${tag} setiap produk satu Barang Masuk (tidak ganda)`, new Set(adj.map((a) => a.shoppingItemId)).size === adj.length && adj.length === Number(n) + 2);
    await open('/r01');
    ok(`${tag} Telur (tidak didapat) kembali ke Rencana`, await has('Telur Ayam'));
    await open('/u01');
    // Tile Rencana Belanja menyebut isi setiap tab (Log Q-326): kini hanya Telur yang kembali ke Rencana
    ok(`${tag} Dashboard: tile Rencana "1 direncanakan"`, await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith('Rencana Belanja, 1 direncanakan'))));
    // Dari Dashboard: pindah tab tidak menambah halaman; Kembali langsung ke Dashboard
    await press('Rencana Belanja');
    await sleep(1200);
    await press('Riwayat', false);
    await sleep(800);
    await press('Sedang Belanja');
    await sleep(800);
    ok(`${tag} tab Sedang Belanja tanpa belanja berjalan → dijelaskan + [Buka Rencana]`, (await has('Tidak ada belanja yang sedang berjalan.')) && (await has('Buka Rencana')));
    await press('Kembali', true);
    await sleep(1200);
    ok(`${tag} pindah tab lalu Kembali → langsung Dashboard`, page.url().endsWith('/u01'), page.url());
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();

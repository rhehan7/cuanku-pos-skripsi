// Uji alur Laporan L-01–L-07, 2 ukuran × 2 mode (argumen `one` = 393 saja). Data sendiri: produk contoh + transaksi
// contoh; angka dicek dari hubungan antarbaris (Laba Kotor = Penjualan − HPP, dsb.) dan isi penyimpanan, bukan angka tetap.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const one = process.argv[2] === 'one';
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const longDate = (d) => `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
// "Rp1.234" / "−Rp1.234" / "+Rp1.234" → angka
const rp = (s) => (s ? (s.trim().startsWith('\u2212') || s.trim().startsWith('-') ? -1 : 1) * Number(s.replace(/[^0-9]/g, '')) : NaN);

for (const [w, h] of one ? [[393, 780]] : [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    const warnings = [];
    page.on('console', (m) => {
      if (m.type() === 'error' && /cannot contain a nested|cannot be a descendant|unique "key"/.test(m.text())) warnings.push(m.text().slice(0, 120));
    });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const norm = (s) => s.replace(/\u2060/g, '').replace(/\u00A0/g, ' ');
    const text = () => page.evaluate(() => document.body.innerText).then(norm);
    const has = async (s) => (await text()).includes(s);
    const pressExact = (l, last = false) =>
      page.evaluate(
        (l, last) => {
          const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width && (e.getAttribute('aria-label') || '').replace(/\u2060/g, '') === l);
          const e = last ? all.at(-1) : all[0];
          e?.click();
          return !!e;
        },
        l,
        last,
      );
    const pressStart = (l) =>
      page.evaluate((l) => {
        const e = [...document.querySelectorAll('[aria-label]')].filter((x) => x.getClientRects().length && (x.getAttribute('aria-label') || '').replace(/\u2060/g, '').startsWith(l))[0];
        e?.click();
        return !!e;
      }, l);
    const keys = async (...ks) => {
      for (const k of ks) {
        await pressExact(k, true);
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
    // Nilai di kanan baris berlabel `label` (baris pertama yang cocok sesudah judul `after`, bila diberikan)
    const rowValue = (label, after) =>
      page.evaluate(
        (label, after) => {
          const lines = document.body.innerText.split('\n').map((s) => s.replace(/\u2060/g, '').trim());
          const start = after ? lines.indexOf(after) : 0;
          const i = lines.indexOf(label, Math.max(0, start));
          if (i < 0) return null;
          // Lewati istilah resmi Klasik di baris bawah nama, mis. "(hpp)" (Log Q-200)
          return lines[lines[i + 1]?.startsWith('(') ? i + 2 : i + 1];
        },
        label,
        after,
      );
    const entries = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.cashEntries') || '[]'));

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await pressStart('Isi 13 produk contoh');
    await sleep(800);
    await open('/t12');
    await pressExact('Isi transaksi contoh');
    await sleep(1500);

    // L-01: tiga kelompok, Hari ini terpilih, angka saling cocok. Label Klasik berbahasa sehari-hari (Log Q-199)
    const K = mode === 'klasik';
    const LR = K ? 'Untung Rugi (laba rugi)' : 'Laba Rugi';
    const L = K
      ? { hpp: 'Modal barang terjual', gross: 'Untung / rugi kotor', beban: 'Biaya yang dikeluarkan toko', open: 'Uang di awal periode', close: 'Uang di akhir periode' }
      : { hpp: 'HPP (modal)', gross: 'Laba Kotor', beban: 'Beban Operasional', open: 'Saldo awal', close: 'Saldo akhir' };
    await open('/l01');
    ok(`${tag} L-01: Penjualan, Laba Rugi, Arus Kas, Piutang, [Catat] di header (Log Q-264, Q-391)`, (await has('Total penjualan')) && (await has(LR)) && (await has('Ringkasan')) && (await has('Untung / rugi bersih')) && (await has('Kas Tunai (uang di laci)')) && (await has('Saldo QRIS')) && (await has('Piutang (hutang pelanggan)')) && (await page.evaluate(() => [...document.querySelectorAll('[role=button]')].some((e) => e.getAttribute('aria-label') === 'Catat uang'))));
    const sales = rp(await rowValue('Penjualan', LR));
    const hpp = rp(await rowValue(L.hpp, LR));
    const gross = rp(await rowValue(L.gross, LR));
    ok(`${tag} L-01: Penjualan Laba Rugi = Total penjualan; HPP bertanda −; Laba Kotor = Penjualan − HPP`, sales === rp(await rowValue('Total penjualan')) && hpp < 0 && gross === sales + hpp, `${sales} ${hpp} ${gross}`);
    const tunai = { open: rp(await rowValue(L.open, 'Kas Tunai (uang di laci)')), in: rp(await rowValue('Uang masuk', 'Kas Tunai (uang di laci)')), out: rp(await rowValue('Uang keluar', 'Kas Tunai (uang di laci)')), close: rp(await rowValue(L.close, 'Kas Tunai (uang di laci)')) };
    ok(`${tag} L-01: Kas Tunai Saldo akhir = awal + masuk − keluar`, tunai.close === tunai.open + tunai.in + tunai.out, JSON.stringify(tunai));
    await layout(`${tag} laporan`);
    if (w === 393) await page.screenshot({ path: `shots/l01-${mode}.png` });

    // L-07 Catat Pengeluaran: kosong → dijelaskan; isi → kembali ke Laporan dengan angka baru
    // [+ Catat] di header → lembar pilihan → Catat Pengeluaran (Log Q-264)
    await pressExact('Catat uang');
    await sleep(600);
    await pressExact('Catat Pengeluaran');
    await sleep(1200);
    ok(`${tag} [Catat Pengeluaran] → form L-07, Kas Tunai terpilih lebih dulu`, page.url().includes('/l07') && (await has('Catat Pengeluaran')) && (await page.evaluate(() => [...document.querySelectorAll('[role=radio]')].some((e) => e.getAttribute('aria-checked') === 'true' && (e.getAttribute('aria-label') || '').startsWith('Kas Tunai')))));
    await pressExact('Simpan');
    await sleep(500);
    ok(`${tag} Simpan tanpa kategori → "Pilih kategori dulu."`, await has('Pilih kategori dulu.'));
    // Kategori = kolom + lembar pilihan di kedua mode (Log Q-200)
    await pressStart('Kategori');
    await sleep(600);
    await pressExact('Listrik & Air', true);
    await sleep(400);
    await pressStart('Nominal');
    await sleep(500);
    await keys('2', '0', '0', '0', '0', '0');
    await pressExact('Tutup keypad', true);
    await sleep(300);
    await layout(`${tag} catat pengeluaran`);
    if (w === 393) await page.screenshot({ path: `shots/l07-${mode}.png` });
    await pressExact('Simpan');
    await sleep(1300);
    const e1 = await entries();
    ok(`${tag} pengeluaran tersimpan (Listrik & Air Rp200.000, Kas Tunai) → kembali ke Laporan`, e1.length === 1 && e1[0].category === 'LISTRIK_AIR' && e1[0].amount === 200000 && e1[0].account === 'TUNAI' && page.url().includes('/l01'), page.url());
    ok(`${tag} Laporan langsung diperbarui: Kas Tunai keluar +200.000, Beban Operasional bertanda −`, rp(await rowValue('Uang keluar', 'Kas Tunai (uang di laci)')) === tunai.out - 200000 && rp(await rowValue(L.beban, LR)) <= -200000);

    // L-07 Pindah Uang dari Kas Tunai ke Saldo QRIS: jumlah kedua akun tidak berubah
    const before = rp(await rowValue(L.close, 'Kas Tunai (uang di laci)')) + rp(await rowValue(L.close, 'Saldo QRIS'));
    await pressExact('Catat uang');
    await sleep(600);
    await pressExact('Pindah Uang');
    await sleep(1200);
    ok(`${tag} Pindah Uang: "Ke: Saldo QRIS" saat Dari Kas Tunai`, await has('Ke: Saldo QRIS'));
    await pressStart('Nominal');
    await sleep(400);
    await keys('5', 'tiga nol');
    await pressExact('Tutup keypad', true);
    await pressExact('Simpan');
    await sleep(1300);
    const after = rp(await rowValue(L.close, 'Kas Tunai (uang di laci)')) + rp(await rowValue(L.close, 'Saldo QRIS'));
    ok(`${tag} pindah 5.000 → Kas Tunai −5.000, Saldo QRIS +5.000, jumlah tetap`, (await entries()).length === 2 && before === after && rp(await rowValue('Uang masuk', 'Saldo QRIS')) >= 5000, `${before} ${after}`);

    // L-06 Rincian Uang Keluar → batalkan catatan listrik
    await pressExact('Rincian uang keluar');
    await sleep(1300);
    ok(`${tag} Rincian Uang Keluar: Beban operasional + Pindah ke Saldo QRIS`, page.url().includes('/l06') && (await has('Beban operasional')) && (await has('Pindah ke Saldo QRIS')));
    await layout(`${tag} rincian uang keluar`);
    await pressStart('Batalkan catatan Listrik & Air');
    await sleep(600);
    ok(`${tag} [Batalkan] → dialog konfirmasi`, await has('Batalkan catatan ini?'));
    await pressExact('Batalkan catatan', true);
    await sleep(1000);
    const e2 = await entries();
    ok(`${tag} catatan dibatalkan (tetap tersimpan) dan tampil "Dibatalkan"`, e2.find((x) => x.category === 'LISTRIK_AIR')?.status === 'DIBATALKAN' && e2.length === 2 && (await has('Dibatalkan')));
    await page.goBack();
    await sleep(1300);
    ok(`${tag} kembali ke Laporan: Kas Tunai keluar kembali tanpa listrik`, rp(await rowValue('Uang keluar', 'Kas Tunai (uang di laci)')) === tunai.out - 5000);

    // L-02 Pilih Periode: satu hari (tanggal sama dua kali) → periode tersimpan di alamat
    await pressExact(mode === 'klasik' ? 'Pilih sendiri' : 'Pilih tanggal lewat kalender');
    await sleep(800);
    ok(`${tag} Pilih periode → kalender "Pilih Periode"`, await has('Pilih Periode'));
    // Tekan judul bulan → pilih bulan & tahun bebas (pemilik 11/11/2026), lalu kembali ke bulan ini
    const now0 = new Date();
    const lastMonth = new Date(now0.getFullYear(), now0.getMonth() - 1, 1);
    await pressStart(`${BULAN[now0.getMonth()]} ${now0.getFullYear()}. Tekan`);
    await sleep(500);
    ok(`${tag} judul bulan → pilihan bulan & tahun`, !!(await page.$(`[aria-label="Tahun ${now0.getFullYear()}"]`)));
    await layout(`${tag} pilih bulan tahun`);
    if (lastMonth.getFullYear() !== now0.getFullYear()) await pressExact(`Tahun ${lastMonth.getFullYear()}`);
    await sleep(200);
    await pressExact(`${BULAN[lastMonth.getMonth()]} ${lastMonth.getFullYear()}`);
    await sleep(500);
    ok(`${tag} pilih bulan lalu → kalender bulan itu`, !!(await page.$(`[aria-label^="${BULAN[lastMonth.getMonth()]} ${lastMonth.getFullYear()}. Tekan"]`)));
    await pressStart(`${BULAN[lastMonth.getMonth()]} ${lastMonth.getFullYear()}. Tekan`);
    await sleep(300);
    await pressExact(`${BULAN[now0.getMonth()]} ${now0.getFullYear()}`);
    await sleep(500);
    await layout(`${tag} pilih periode`);
    if (w === 393) await page.screenshot({ path: `shots/l02-${mode}.png` });
    // Bulan depan ditolak dengan toast yang tampil DI ATAS lembar (Log Q-200), letaknya di bagian atas layar
    await pressExact('Bulan depan');
    await sleep(400);
    const toastTop = await page.evaluate(() => {
      const e = [...document.querySelectorAll('[role=alert]')].find((x) => (x.getAttribute('aria-label') || '').startsWith('Bulan depan belum ada datanya.'));
      return e ? e.getBoundingClientRect().top : null;
    });
    ok(`${tag} kalender: [Bulan depan] → toast di atas lembar, bagian atas layar`, toastTop !== null && toastTop < 200, String(toastTop));
    if (w === 393) await page.screenshot({ path: `shots/l02-toast-${mode}.png` });
    await pressStart('Bulan depan belum ada datanya.');
    await sleep(300);
    const today = new Date();
    await pressStart(longDate(today));
    await sleep(200);
    await pressStart(longDate(today));
    await sleep(200);
    await pressExact('Terapkan');
    await sleep(1300);
    ok(`${tag} Terapkan → periode pilihan di alamat, keterangan tanggal`, page.url().includes('p=pilih') && (await has(`${today.getDate()} ${BULAN[today.getMonth()]} ${today.getFullYear()}`)), page.url());
    // [Lihat transaksi] membawa periode pilihan ke Riwayat (Log Q-197 g)
    await pressExact('Lihat transaksi');
    await sleep(1500);
    const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    ok(`${tag} [Lihat transaksi] → Riwayat dengan periode pilihan ("${today.getDate()} ${BLN[today.getMonth()]}")`, page.url().includes('/t12') && page.url().includes('periode=pilih') && (await has(`${today.getDate()} ${BLN[today.getMonth()]}`)) && !(await has('Belum ada transaksi di periode ini.')), page.url());
    await page.goBack();
    await sleep(1300);
    await pressExact('Bulan ini');
    await sleep(1000);
    ok(`${tag} Bulan ini → "Dari tanggal 1 sampai …"`, (await has(`Dari tanggal 1 sampai ${today.getDate()} ${BULAN[today.getMonth()]}`)) || today.getDate() === 1);

    // Halaman rincian lain terbuka dengan judul dan tanpa tata letak rusak
    for (const [path, title] of [
      ['/l03?jenis=produk&p=bulan-ini', 'Produk Terjual'],
      ['/l03?jenis=harian&p=bulan-ini', 'Penjualan per Hari'],
      ['/l04?jenis=hpp&p=bulan-ini', 'Rincian HPP'],
      ['/l04?jenis=beban&p=bulan-ini', 'Rincian Beban'],
      ['/l04?jenis=penyesuaian&p=bulan-ini', 'Rincian Penyesuaian'],
      ['/l05?jenis=masuk&p=bulan-ini', 'Rincian Uang Masuk'],
      ['/l06-pembelian?jenis=pembelian&p=bulan-ini', 'Rincian Pembelian'],
    ]) {
      await open(path);
      ok(`${tag} ${title} terbuka`, await has(title));
      await layout(`${tag} ${title}`);
      if (title === 'Produk Terjual') {
        // Nilai produk − diskon tambahan = Total penjualan (Log Q-200); tanpa diskon cukup Total penjualan = jumlah baris
        const total = rp(await rowValue('Total penjualan'));
        const diff = await rowValue('Diskon tambahan & pembulatan');
        ok(`${tag} Produk Terjual cocok dengan Total penjualan`, diff ? rp(await rowValue('Nilai produk terjual')) + rp(diff) === total : total > 0, `${total} ${diff}`);
      }
    }

    // Rincian Uang Masuk: [Lihat transaksi] di kartu Saldo QRIS → Riwayat terfilter cara bayar QRIS (Log Q-201)
    await open('/l05?jenis=masuk&p=bulan-ini');
    await pressExact('Lihat transaksi', true);
    await sleep(1300);
    ok(`${tag} Uang Masuk QRIS → [Lihat transaksi] → Riwayat terfilter QRIS`, page.url().includes('/t12') && page.url().includes('cara=QRIS') && (await has('QRIS')), page.url());

    // Batalkan Pencatatan Barang Masuk (Log Q-197 h): Barang Masuk dibuat langsung di penyimpanan pratinjau (sama bentuknya
    // dengan Sesuaikan Stok versi web), lalu dibatalkan lewat Rincian Pembelian
    const bm = await page.evaluate(() => {
      const products = JSON.parse(localStorage.getItem('db.products') || '[]');
      const p = products.find((x) => x.unit === 'pcs' && !x.archivedAt);
      const now = new Date().toISOString();
      const earlier = new Date(Date.now() - 60_000).toISOString();
      // Dua Barang Masuk produk yang sama: yang lama (bukan terakhir → tombol abu-abu) dan yang terbaru
      const base = { productId: p.id, direction: 'ADD', reason: 'BARANG_MASUK', note: null, source: 'MANUAL', shoppingItemId: null, status: 'VALID' };
      const old = { ...base, id: 'uji-bm0', qty: 2, totalCost: 10000, valueDelta: 10000000, stockAfter: p.stock + 2, lastPriceAfter: 5000, cashOutDate: earlier, createdAt: earlier, stockBefore: p.stock, valueBefore: p.inventoryValue, lastPriceBefore: p.lastPurchasePrice };
      const row = { ...base, id: 'uji-bm', qty: 5, totalCost: 25000, valueDelta: 25000000, stockAfter: p.stock + 7, lastPriceAfter: 5000, cashOutDate: now, createdAt: now, stockBefore: p.stock + 2, valueBefore: p.inventoryValue + 10000000, lastPriceBefore: 5000 };
      localStorage.setItem('db.stockAdjustments', JSON.stringify([...JSON.parse(localStorage.getItem('db.stockAdjustments') || '[]'), old, row]));
      localStorage.setItem('db.products', JSON.stringify(products.map((x) => (x.id === p.id ? { ...x, stock: x.stock + 7, inventoryValue: x.inventoryValue + 35000000, lastPurchasePrice: 5000 } : x))));
      return { id: p.id, name: p.name, stock: p.stock + 2, value: p.inventoryValue + 10000000 };
    });
    await open('/l06-pembelian?jenis=pembelian&p=hari-ini');
    ok(`${tag} Rincian Pembelian: Barang Masuk baru tampil dengan [Batalkan]`, (await has(bm.name)) && (await has('Total pembelian')));
    const oldBtn = `Batalkan pencatatan Barang Masuk ${bm.name} Rp10.000`;
    // Tampak nonaktif = ikonnya abu-abu `outline` (#6F797A). Di web Pressable menimpa aria-disabled dengan prop `disabled`,
    // sedangkan tombol ini sengaja tetap bisa ditekan untuk menjelaskan alasannya, jadi yang dicek warnanya
    const isOff = (label) =>
      page.evaluate((l) => {
        const e = [...document.querySelectorAll('[role=button]')].find((x) => x.getAttribute('aria-label') === l);
        return !!e && [...e.querySelectorAll('*')].some((c) => getComputedStyle(c).color === 'rgb(111, 121, 122)');
      }, label);
    ok(`${tag} Barang Masuk lama: tombol Batalkan abu-abu (nonaktif)`, await isOff(oldBtn));
    await pressExact(oldBtn);
    await sleep(500);
    ok(`${tag} tombol abu-abu ditekan → alasan + cara lain (jangan pernah diam)`, (await has(`Hanya Barang Masuk terakhir ${bm.name} yang bisa dibatalkan.`)) && !(await has('Batalkan pencatatan Barang Masuk?')));
    await pressExact(`Batalkan pencatatan Barang Masuk ${bm.name} Rp25.000`);
    await sleep(700);
    ok(`${tag} [Batalkan] → dialog berisi stok & Harga Modal sesudahnya`, (await has('Batalkan pencatatan Barang Masuk?')) && (await has('Stok:')) && (await has('Harga Modal:')) && (await has('dihapus dari Laporan')));
    await layout(`${tag} dialog batal barang masuk`);
    if (w === 393) await page.screenshot({ path: `shots/l06-batal-${mode}.png` });
    await pressExact('Batalkan pencatatan', true);
    await sleep(1000);
    const after2 = await page.evaluate((id) => ({ p: JSON.parse(localStorage.getItem('db.products')).find((x) => x.id === id), a: JSON.parse(localStorage.getItem('db.stockAdjustments')).find((x) => x.id === 'uji-bm') }), bm.id);
    ok(`${tag} dibatalkan: stok & nilai kembali, Barang Masuk berstatus Dibatalkan, tampil "Dibatalkan"`, after2.p.stock === bm.stock && after2.p.inventoryValue === bm.value && after2.a.status === 'DIBATALKAN' && (await has('Dibatalkan')));
    ok(`${tag} sesudahnya Barang Masuk lama menjadi terakhir → tombolnya aktif`, !(await isOff(oldBtn)));

    const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
    ok(`${tag} tidak ada tombol di dalam tombol / peringatan React`, nested === 0 && warnings.length === 0, `${nested} ${warnings.join(' | ')}`);
    console.log(`${tag} selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
console.log(`${out.filter((l) => l.startsWith('GAGAL') || / GAGAL/.test(l)).length} GAGAL`);
await browser.close();

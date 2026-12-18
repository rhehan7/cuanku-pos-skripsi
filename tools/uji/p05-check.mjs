// Uji alur P-05 Pengaturan Harga (+ sambungan dari P-04/P-06), 2 ukuran × 2 mode.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);

for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, '').replace(/\u00A0/g, ' '));
    const rawText = () => page.evaluate(() => document.body.innerText);
    const press = (l, role = 'button', x = false) =>
      page.evaluate((l, r, x) => { const e = [...document.querySelectorAll(`[role=${r}]`)].filter((e) => e.offsetParent !== null).find((e) => (x ? e.getAttribute('aria-label') === l : (e.getAttribute('aria-label') || '').startsWith(l))); e?.click(); return !!e; }, l, role, x);
    const keys = async (seq) => {
      for (const k of seq) {
        await press(k, 'button', true);
        await sleep(60);
      }
      await press('Tutup keypad', 'button', true);
      await sleep(400);
    };
    // Tombol terakhir yang namanya diawali `l` (mis. kolom Ukuran di kartu paket terbaru)
    const pressLast = (l) => page.evaluate((l) => { const es = [...document.querySelectorAll('[role=button]')].filter((e) => e.offsetParent !== null && (e.getAttribute('aria-label') || '').startsWith(l)); es.at(-1)?.click(); return es.length; }, l);
    const typeInto = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l && e.offsetParent !== null), label);
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      await hnd.type(value);
      await sleep(200);
    };
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const label = (l) => page.evaluate((l) => [...document.querySelectorAll('[role=button]')].filter((e) => e.offsetParent !== null).map((e) => e.getAttribute('aria-label') || '').filter((a) => a.startsWith(l)), l);

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);

    // Q-71f: tombol Kembali di Klasik timbul (berbingkai + sisi bawah), di Modern tetap ikon rata
    const back = async () => page.evaluate(() => { const e = [...document.querySelectorAll('[role=button]')].find((x) => x.getAttribute('aria-label') === 'Kembali' && x.offsetParent !== null); if (!e) return null; const c = getComputedStyle(e); return { shadow: c.boxShadow, border: c.borderTopWidth }; });
    // 1. Contoh dari Pratinjau: Telur Ayam, 4 paket, Coba Hitung 1¼ kg dan 600 gram (tabel E.2)
    // Dibuka dari daftar Pratinjau (ada halaman sebelumnya, seperti di aplikasi)
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await sleep(1000);
    await press('Pengaturan Harga (contoh Telur Ayam)', 'button', true);
    await sleep(1500);
    let t = await text();
    ok(`${tag} contoh: Telur + Harga Jual terkunci di atas + 3 paket, tanpa peringatan`, t.includes('Telur Ayam (contoh)') && t.includes('Harga untuk pembelian banyak sekaligus. Ukuran dalam kg atau gram.') && (await label('Harga Jual: Rp30.500')).length === 1 && (mode === 'klasik' ? t.includes("Harga untuk beli 1 kg. Jika ingin diubah, tekan '← Kembali' lalu ubah nilai kolom Harga Jual.") : !t.includes('Harga untuk beli 1 kg')) && (await label('Hapus paket')).length === 3 && !t.includes('Periksa harga paket ini'), (await label('Harga Jual')).join('|'));
    await press('Harga Jual');
    await sleep(400);
    { const k = await back(); ok(`${tag} tombol Kembali ${mode === 'klasik' ? 'timbul' : 'rata'}`, k && (mode === 'klasik' ? k.shadow !== 'none' && k.border === '2px' : k.shadow === 'none'), JSON.stringify(k)); }
    ok(`${tag} kartu terkunci ditekan → dijelaskan`, (await text()).includes(mode === 'klasik' ? "Harga Jual tidak bisa diubah di sini. Tekan '← Kembali' lalu ubah nilai kolom Harga Jual." : 'Harga Jual tidak bisa diubah di sini. Tekan ← (kembali) lalu ubah kolom Harga Jual.'));
    // Harga paket di bawah modal (C.5): contoh Telur bermodal Rp26.500/kg → ¼ kg Rp5.000 < modal ¼ kg Rp6.625
    await press('Harga paket');
    await sleep(400);
    await keys(['Kosongkan', '5', '0', '0', '0']);
    ok(`${tag} harga paket di bawah modal → error`, (await text()).includes('Harga paket ¼ kg Rp5.000 lebih murah dari harga modalnya Rp6.625. Produk ini dijual rugi.'));
    await press('Harga paket');
    await sleep(400);
    await keys(['Kosongkan', '8', '0', '0', '0']);
    ok(`${tag} harga paket diperbaiki → error hilang`, !(await text()).includes('lebih murah dari harga modalnya'));
    // Laporan pemilik: hanya ¼ dan ½ kg (hapus 2 kg), beli 1 kg → Rp30.500 (Harga Jual) di kedua cara
    await press('Hapus paket 3');
    await sleep(300);
    await press('Jumlah beli');
    await sleep(400);
    await keys(['1']);
    t = await text();
    ok(`${tag} 1 kg tanpa paket 1 kg → Rp30.500 kedua cara`, JSON.stringify((t.match(/Dibayar pembeli\s*Rp[\d.]+/g) || []).map((x) => x.replace(/\s+/g, ' '))) === JSON.stringify(['Dibayar pembeli Rp30.500', 'Dibayar pembeli Rp30.500']) && t.includes('Paket 1 kg') && !t.includes('1 paket') && !t.includes('Perhitungan pembelian') && t.includes('Jumlah pembelian sama dengan ukuran paket, tanpa perhitungan sisa eceran.') && t.includes('Jumlah pembelian sama dengan ukuran paket. Harga paket digunakan secara langsung.') && !t.includes('Harga acuan'));
    await layout(`${tag} P-05 1 kg`);
    if (w === 393) await page.screenshot({ path: `shots/p05-${mode}-1kg.png` });
    await press('Jumlah beli');
    await sleep(300);
    await press('Kosongkan', 'button', true);
    await press('Tutup keypad', 'button', true);
    await sleep(300);
    await layout(`${tag} P-05 awal`);
    if (w === 393) await page.screenshot({ path: `shots/p05-${mode}-awal.png` });
    await press('Jumlah beli');
    await sleep(500);
    await keys(['1', 'seperempat']);
    t = await text();
    const bayar = (s) => (s.match(/Dibayar pembeli\s*Rp[\d.]+/g) || []).map((x) => x.replace(/\s+/g, ' '));
    ok(`${tag} 1¼ kg: Sisa 38.500, Grosir 38.500`, JSON.stringify(bayar(t)) === JSON.stringify(['Dibayar pembeli Rp38.500', 'Dibayar pembeli Rp38.500']), bayar(t).join(' | '));
    ok(`${tag} cara bawaan tampil lebih dulu`, t.split('Cara bawaan toko').length === 2 && t.indexOf('Cara bawaan toko') < t.indexOf('Harga paket + sisanya eceran') && t.indexOf('Harga paket + sisanya eceran') < t.indexOf('Harga paket (grosir) untuk seluruh jumlah beli'));
    // Jumlah beli ke gram lalu 600
    await page.evaluate(() => {
      const g = [...document.querySelectorAll('[role=radiogroup]')].find((r) => (r.getAttribute('aria-label') || '').includes('Jumlah beli'));
      [...g.querySelectorAll('[role=radio]')].find((r) => r.getAttribute('aria-label') === 'gram')?.click();
    });
    await sleep(400);
    await press('Jumlah beli');
    await sleep(400);
    await press('Kosongkan', 'button', true);
    await keys(['6', '0', '0']);
    t = await text();
    ok(`${tag} 600 gram: kedua cara Rp19.000 + rincian`, bayar(t).every((b) => b.endsWith('Rp19.000')) && bayar(t).length === 2 && t.includes('Paket ½ kg') && !t.includes('1 paket') && t.includes('Sisa 100 gram × Rp32') && t.includes('Harga acuan paket ¼ kg') && t.includes('Rp8.000 ÷ 250 gram') && t.includes('Rp32/gram') && t.includes('Barang dihitung menggunakan harga paket terlebih dahulu. Jika ada sisa, sisanya menggunakan harga eceran berdasarkan harga per gram paket acuan.') && t.includes('600 gram × Rp31') && t.includes('Harga acuan paket ½ kg') && t.includes('Rp15.500 ÷ 500 gram') && t.includes('Rp31/gram') && t.includes('Harga per gram dihitung dari paket acuan, lalu dikalikan dengan seluruh jumlah pembelian.') && t.split('Rincian perhitungan').length === 3 && t.split('Perhitungan pembelian').length === 3 && t.includes('+Rp300') && t.includes('+Rp400') && !t.includes('Subtotal'), bayar(t).join(' | '));
    // Gulir ke kartu hasil untuk tangkapan layar
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Cara bawaan toko'))?.scrollIntoView({ block: 'start' }));
    await sleep(400);
    await layout(`${tag} P-05 hasil hitung`);
    if (w === 393) await page.screenshot({ path: `shots/p05-${mode}-hitung.png`, fullPage: false });
    await press('Jumlah beli');
    await sleep(400);
    await press('Kosongkan', 'button', true);
    await keys(['1', '1', '0', '0']);
    t = await text();
    ok(`${tag} 1.100 gram: Rp30,50/gram (Grosir), sisa × Rp32, kedua Rp34.000`, bayar(t).every((b) => b.endsWith('Rp34.000')) && t.includes('1.100 gram × Rp30,50') && t.includes('Rp30.500 ÷ 1.000 gram') && t.includes('Rp30,50/gram') && t.includes('+Rp450') && t.includes('Sisa 100 gram × Rp32'), bayar(t).join(' | '));
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Harga paket (grosir)'))?.scrollIntoView({ block: 'start' }));
    await sleep(400);
    await layout(`${tag} P-05 hasil 1.100 gram`);
    if (w === 393) await page.screenshot({ path: `shots/p05-${mode}-hitung-grosir.png`, fullPage: false });
    await press('Jumlah beli');
    await sleep(400);
    await press('Kosongkan', 'button', true);
    await keys(['2', '4', '0']);
    t = await text();
    ok(`${tag} 240 gram: Rp8.000 + pemberitahuan "Harganya sama dengan ¼ kg" di kedua kartu (Q-69)`, bayar(t).every((b) => b.endsWith('Rp8.000')) && t.split('Harganya sama dengan ¼ kg').length === 3 && t.includes('Pembeli bisa mendapat ¼ kg dengan harga yang sama (Rp8.000), 10 gram lebih banyak.'), bayar(t).join(' | '));
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Cara bawaan toko'))?.scrollIntoView({ block: 'start' }));
    await sleep(400);
    await layout(`${tag} P-05 hasil 240 gram`);
    // Q-69 + pemilik 04/11/2026: [Ganti jadi ¼ kg] di kartu hasil mengisi kolom Jumlah beli dengan 250 gram
    ok(`${tag} 240 gram: tombol [Ganti jadi ¼ kg] ada`, await pressLast('Ganti jadi'));
    await sleep(500);
    t = await text();
    ok(`${tag} [Ganti jadi] → Jumlah beli 250 gram, pemberitahuan hilang`, (await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith('Jumlah beli: 250 gram')))) && !t.includes('Harganya sama dengan ¼ kg') && bayar(t).every((b) => b.endsWith('Rp8.000')));
    // Q-72: baris minus diberi nama "Potongan" + penjelasan asal angkanya (490 gram = ¼ kg + 240 gram → paket ½ kg)
    await press('Jumlah beli');
    await sleep(400);
    await press('Kosongkan', 'button', true);
    await keys(['4', '9', '0']);
    t = await text();
    ok(`${tag} 490 gram: baris Potongan −Rp180 + penjelasan`, t.includes('Potongan') && t.includes('−Rp180') && t.includes('Semua baris di atas berjumlah Rp15.680. Ini lebih mahal dari paket ½ kg (Rp15.500), jadi diberi potongan Rp180 supaya harganya sama dengan paket ½ kg.') && (await page.evaluate(() => [...document.querySelectorAll('span, div')].some((e) => e.children.length === 0 && e.textContent === 'Semua baris di atas berjumlah Rp15.680.' && /700Bold/.test(getComputedStyle(e).fontFamily)))) && !t.includes('Disamakan dengan harga'));
    await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Cara bawaan toko'))?.scrollIntoView({ block: 'start' }));
    await sleep(400);
    await layout(`${tag} P-05 hasil 490 gram (Potongan)`);
    if (w === 393) await page.screenshot({ path: `shots/p05-${mode}-potongan.png` });
    if (w === 393) await page.screenshot({ path: `shots/p05-${mode}-hitung-240.png`, fullPage: false });
    // Kartu baru tanpa pesan; ukuran 1 kg langsung dijelaskan; harga kosong ditandai setelah kartu ditinggal (pemilik 02/11)
    await press('Tambah Harga Paket', 'button', true);
    await sleep(400);
    t = await text();
    ok(`${tag} kartu baru tanpa pesan "Isi …"`, !t.includes('Isi ukuran paket.') && !t.includes('Isi harga paket.'));
    await pressLast('Ukuran');
    await sleep(400);
    await press('1', 'button', true);
    await sleep(300);
    t = await text();
    ok(`${tag} ukuran 1 kg langsung ditolak; harga belum ditandai selama mengetik`, t.includes('1 kg sudah memakai Harga Jual. Ubah ukurannya atau hapus paket ini.') && !t.includes('Isi harga paket.'));
    await press('Tutup keypad', 'button', true);
    await sleep(300);
    ok(`${tag} kartu ditinggal → "Isi harga paket."`, (await text()).includes('Isi harga paket.'));
    // 5 kg Rp152.500 = 5 × Harga Jual (contoh pemilik) → peringatan langsung
    await pressLast('Ukuran');
    await sleep(400);
    await press('Kosongkan', 'button', true);
    await keys(['5']);
    await pressLast('Harga paket');
    await sleep(400);
    await page.keyboard.type('152500');
    await press('Tutup keypad', 'button', true);
    await sleep(300);
    t = await text();
    ok(`${tag} 5 kg = 5 × Harga Jual → peringatan langsung`, !t.includes('Isi harga paket.') && t.includes('Periksa harga paket ini') && t.includes('Paket yang lebih besar biasanya lebih murah per kg, tetapi paket 5 kg ini (Rp152.500) sama dengan beli 5 kg dengan Harga Jual per kg (5 × Rp30.500 = Rp152.500). Kalau memang sengaja, tetap bisa disimpan, jadi abaikan saja pesan ini!'));
    // ¼ kg Rp7.500 (contoh pemilik): lebih murah per kg dari paket lebih besar → peringatan di kartu ¼ kg
    await press('Harga paket');
    await sleep(400);
    await press('Kosongkan', 'button', true);
    await page.keyboard.type('7500');
    await press('Tutup keypad', 'button', true);
    await sleep(300);
    t = await text();
    ok(`${tag} angka dan satuan di peringatan disambung (tidak terpatah)`, (await rawText()).includes('beli ½\u00A0kg (2\u00A0×\u00A0Rp7.500'));
    ok(`${tag} ¼ kg Rp7.500 → peringatan 2 poin (paket ½ kg + Harga Jual, Q-72)`, t.includes('Paket yang lebih kecil biasanya lebih mahal per kg, tetapi dengan harga paket ¼ kg ini:') && t.includes('beli ½ kg (2 × Rp7.500 = Rp15.000) lebih murah dari paket ½ kg (Rp15.500)') && t.includes('beli 1 kg (4 × Rp7.500 = Rp30.000) lebih murah dari Harga Jual 1 kg (Rp30.500)'));
    // Huruf tebal (Q-72 pilihan C): paket yang diperiksa, kata perbandingan, kedua nominal
    const bold = await page.evaluate(() => [...document.querySelectorAll('span, div')].filter((e) => e.children.length === 0 && /700Bold/.test(getComputedStyle(e).fontFamily)).map((e) => e.textContent));
    ok(`${tag} peringatan: bagian penting tebal`, ['paket ¼ kg ini', 'Rp15.000', 'lebih murah dari', 'Rp15.500', 'Rp30.000', 'Rp30.500'].every((b) => bold.some((x) => (x || '').replace(/\u00A0/g, ' ') === b)), bold.slice(0, 20).join(' | '));
    await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Hapus paket 1'))?.scrollIntoView({ block: 'start' }));
    await sleep(400);
    await layout(`${tag} P-05 peringatan berat`);
    if (w === 393) await page.screenshot({ path: `shots/p05-${mode}-peringatan-berat.png` });
    await press('Simpan Harga Paket', 'button', true);
    await sleep(600);
    t = await text();
    ok(`${tag} simpan → dialog "Periksa harga paket" berisi kedua paket`, t.includes('Periksa harga paket') && t.includes('Paket yang lebih kecil biasanya lebih mahal per kg, tetapi dengan harga paket ¼ kg:') && t.includes('beli 1 kg (4 × Rp7.500 = Rp30.000) lebih murah dari Harga Jual 1 kg (Rp30.500)') && t.includes('Paket yang lebih besar biasanya lebih murah per kg, tetapi paket 5 kg (Rp152.500) sama dengan beli 5 kg dengan Harga Jual per kg (5 × Rp30.500 = Rp152.500).'));
    await press('Periksa lagi', 'button', true);
    await sleep(400);
    // Tambah paket kosong → Simpan → semua kolom kosong ditandai; Kembali dengan perubahan → konfirmasi
    await press('Tambah Harga Paket', 'button', true);
    await sleep(400);
    await press('Simpan Harga Paket', 'button', true);
    await sleep(600);
    t = await text();
    ok(`${tag} paket kosong → "Isi ukuran paket." + "Isi harga paket."`, t.includes('Isi ukuran paket.') && t.includes('Isi harga paket.'));
    await press('Kembali');
    await sleep(700);
    ok(`${tag} keluar dengan perubahan → konfirmasi`, (await text()).includes('Keluar tanpa menyimpan?'));
    await press('Lanjut isi', 'button', true);
    await sleep(400);

    // 2. Dari Tambah Produk: tombol nonaktif sebelum Harga Jual, lalu paket tidak lebih murah → peringatan → simpan
    await page.goto(`${BASE}/p04`, { waitUntil: 'networkidle0' });
    await sleep(1300);
    await press('Atur harga paket');
    await sleep(500);
    ok(`${tag} Harga Jual kosong → tombol menjelaskan alasannya`, (await text()).includes('Isi Harga Jual dulu, karena harga paket dibandingkan dengan harga eceran.'));
    await typeInto('Nama Produk', 'Kopi Uji Paket');
    // Bug pemilik 02/11: Harga Jual diketik dengan keyboard laptop, keypad masih terbuka saat [Atur harga paket] ditekan,
    // lalu ketikan di P-05 ikut masuk ke Harga Jual (2000 → 20005068). Diulang persis.
    await page.evaluate(() => document.activeElement?.blur());
    await press('Harga Jual');
    await sleep(400);
    await page.keyboard.type('2000');
    await sleep(200);
    await press('Atur harga paket');
    await sleep(1300);
    t = await text();
    ok(`${tag} P-05 dari Tambah Produk: nama + Harga Jual terkunci, belum ada paket`, page.url().includes('/p05') && t.includes('Kopi Uji Paket') && t.includes('Belum ada harga paket.') && (await label('Harga Jual: Rp2.000')).length === 1 && (mode === 'klasik' ? t.includes("Harga untuk beli 1 pcs (eceran). Jika ingin diubah, tekan '← Kembali' lalu ubah nilai kolom Harga Jual.") : !t.includes('Harga untuk beli 1 pcs')), page.url());
    await press('Tambah Harga Paket', 'button', true);
    await sleep(400);
    await press('Ukuran');
    await sleep(400);
    await page.keyboard.type('10');
    await press('Tutup keypad', 'button', true);
    await sleep(300);
    await press('Harga paket');
    await sleep(400);
    await page.keyboard.type('20000');
    await press('Tutup keypad', 'button', true);
    await sleep(300);
    t = await text();
    ok(`${tag} peringatan langsung di bawah kartu (sebelum simpan)`, t.includes('Periksa harga paket ini') && t.includes('Paket yang lebih besar biasanya lebih murah per pcs, tetapi paket 10 pcs ini (Rp20.000) sama dengan beli 10 pcs dengan Harga Jual per pcs (10 × Rp2.000 = Rp20.000). Kalau memang sengaja, tetap bisa disimpan, jadi abaikan saja pesan ini!'));
    await layout(`${tag} P-05 peringatan langsung`);
    if (w === 393) await page.screenshot({ path: `shots/p05-${mode}-peringatan.png` });
    await press('Simpan Harga Paket', 'button', true);
    await sleep(700);
    t = await text();
    ok(`${tag} 10 pcs Rp20.000 → dialog peringatan saat simpan`, t.includes('Periksa harga paket') && t.includes('Paket yang lebih besar biasanya lebih murah per pcs, tetapi paket 10 pcs (Rp20.000) sama dengan beli 10 pcs dengan Harga Jual per pcs (10 × Rp2.000 = Rp20.000).'));
    await layout(`${tag} dialog peringatan`);
    await press('Tetap simpan', 'button', true);
    await sleep(1500);
    t = await text();
    ok(`${tag} tetap simpan → kembali ke Tambah Produk + pesan + daftar paket`, page.url().endsWith('/p04') && t.includes('Harga paket dicatat. Tekan Simpan Produk supaya ikut tersimpan.') && t.includes('10 pcs Rp20.000') && (await label('Ubah harga paket')).length === 1, page.url());
    ok(`${tag} ketikan di P-05 tidak masuk ke Harga Jual + keypad form tertutup`, (await label('Harga Jual: Rp2.000')).length === 1 && !(await page.evaluate(() => [...document.querySelectorAll('[role=button]')].some((e) => { if (e.getAttribute('aria-label') !== 'Tutup keypad') return false; const r = e.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight && r.bottom > 0; }))), (await label('Harga Jual')).join('|'));
    // Ganti satuan → paket ikut dikosongkan
    await press('berat', 'radio');
    await sleep(500);
    t = await text();
    ok(`${tag} ganti satuan → harga paket dikosongkan + dijelaskan`, t.includes('Harga paket dikosongkan') && !t.includes('10 pcs Rp20.000'));
    await press('pcs', 'radio');
    await sleep(500);
    // Lengkapi produk, isi paket lagi (18.000, aman) lalu simpan produk
    await press('Atur harga paket');
    await sleep(1300);
    await press('Tambah Harga Paket', 'button', true);
    await sleep(400);
    await press('Ukuran');
    await sleep(400);
    await keys(['1', '0']);
    await press('Harga paket');
    await sleep(400);
    await keys(['1', '8', '0', '0', '0']);
    await press('Simpan Harga Paket', 'button', true);
    await sleep(1500);
    await press('Kategori');
    await sleep(700);
    await press('Minuman', 'radio');
    await sleep(500);
    await press('Stok Minimum');
    await sleep(400);
    await keys(['5']);
    await press('Simpan Produk', 'button', true);
    await sleep(1800);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.name === 'Kopi Uji Paket'));
    ok(`${tag} produk tersimpan bersama paketnya`, JSON.stringify(saved?.packages) === JSON.stringify([{ size: 10, price: 18000 }]), JSON.stringify(saved?.packages));

    // 3. Edit Produk: paket tampil, ubah harga paket → Simpan Perubahan
    await page.goto(`${BASE}/p06?id=${saved?.id}`, { waitUntil: 'networkidle0' });
    await sleep(1300);
    ok(`${tag} Edit Produk menampilkan paket tersimpan`, (await text()).includes('10 pcs Rp18.000'));
    await press('Ubah harga paket');
    await sleep(1300);
    await press('Harga paket');
    await sleep(400);
    await keys(['1', '7', '0', '0', '0']);
    await press('Simpan Harga Paket', 'button', true);
    await sleep(1500);
    t = await text();
    ok(`${tag} kembali ke Edit Produk: pesan "Simpan Perubahan" + paket baru`, t.includes('Tekan Simpan Perubahan supaya ikut tersimpan.') && t.includes('10 pcs Rp17.000'));
    await press('Simpan Perubahan', 'button', true);
    await sleep(1800);
    const after = await page.evaluate((id) => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.id === id), saved?.id);
    ok(`${tag} Simpan Perubahan menyimpan harga paket baru`, JSON.stringify(after?.packages) === JSON.stringify([{ size: 10, price: 17000 }]), JSON.stringify(after?.packages));
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();

// Uji P-02 action sheet + P-06 Edit Produk (versi web), 2 ukuran × 2 mode.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);

for (const [w, h] of (process.argv[2] === 'one' ? [[393, 780]] : [[393, 780], [360, 800]])) {
  for (const mode of (process.argv[2] === 'one' ? ['klasik'] : ['klasik', 'modern'])) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(180000);
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const press = (label, role = 'button', exact = false) =>
      page.evaluate(
        (l, r, x) => {
          const el = [...document.querySelectorAll(`[role=${r}]`)].filter((e) => e.offsetParent !== null).find((e) => (x ? e.getAttribute('aria-label') === l : (e.getAttribute('aria-label') || '').startsWith(l)));
          el?.click();
          return !!el;
        },
        label,
        role,
        exact,
      );
    const keys = async (seq) => {
      for (const k of seq) {
        await press(k, 'button', true);
        await sleep(80);
      }
      await press('Tutup keypad', 'button', true);
      await sleep(400);
    };
    const inputValue = (label) => page.evaluate((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l && e.offsetParent !== null)?.value, label);
    const typeInto = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l && e.offsetParent !== null), label);
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      await hnd.type(value);
      await sleep(200);
    };
    const scrollEnd = () =>
      page.evaluate(() => {
        const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight).pop();
        if (s) s.scrollTop = s.scrollHeight;
      });
    const openEdit = async (name) => {
      await press(name);
      await sleep(700);
      await press('Edit Produk', 'button', true);
      await sleep(1500);
    };

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await scrollEnd();
    await sleep(400);
    await press('Isi 13 produk contoh');
    await sleep(900);

    // P-02 → P-06 (produk berat dengan stok)
    await openEdit('Telur Ayam');
    ok(`${tag} P-02 [Edit Produk] → P-06`, /\/p06\?id=/.test(page.url()), page.url().replace(BASE, ''));
    let t = await text();
    ok(`${tag} isian terisi dari HP (nama, harga, stok minimum)`, (await inputValue('Nama Produk')) === 'Telur Ayam' && t.includes('28.000') && t.includes('Stok Minimum'));
    ok(`${tag} satuan terkunci + alasan`, t.includes('Tidak bisa diubah karena produk ini sudah punya stok.'));
    ok(`${tag} Persediaan: stok, harga beli terakhir, harga modal`, t.includes('Persediaan') && t.includes('Rp23.800/kg') && t.includes('Harga Modal (Rata-rata)'));
    await layout(`${tag} P-06 awal`);
    if (w === 393) await page.screenshot({ path: `shots/p06-${mode}-393-awal.png` });

    await press('Simpan Perubahan');
    await sleep(500);
    ok(`${tag} simpan tanpa perubahan → dijelaskan`, (await text()).includes('Belum ada yang diubah'));

    // §1.6: isian berubah lalu [Sesuaikan Stok] → "Simpan perubahan dulu?"; [Batal] tetap, [Buang Perubahan] → P-09 + isian kembali
    await typeInto('Nama Produk', 'Telur Ayam Kampung');
    await press('Sesuaikan Stok', 'button', true);
    await sleep(600);
    ok(`${tag} [Sesuaikan Stok] dengan isian berubah → tanya simpan dulu`, (await text()).includes('Simpan perubahan dulu?'));
    await press('Batal', 'button', true);
    await sleep(400);
    ok(`${tag} [Batal] → tetap di Edit Produk, isian tetap`, page.url().includes('/p06') && (await inputValue('Nama Produk')) === 'Telur Ayam Kampung');
    await press('Sesuaikan Stok', 'button', true);
    await sleep(600);
    await press('Buang Perubahan', 'button', true);
    await sleep(1500);
    ok(`${tag} [Buang Perubahan] → Sesuaikan Stok`, page.url().includes('/p09'));
    await page.goBack();
    await sleep(1500);
    ok(`${tag} kembali → isian seperti tersimpan`, page.url().includes('/p06') && (await inputValue('Nama Produk')) === 'Telur Ayam');

    // Harga jual di bawah harga modal → error + dialog
    await press('Harga Jual');
    await sleep(500);
    await keys(['2', '0', '0', '0', '0']);
    t = await text();
    ok(`${tag} harga jual < modal → error "Harga jual … lebih murah dari harga modal"`, t.includes('Harga jual Rp20.000/kg lebih murah dari harga modal Rp23.800/kg'));
    await press('Simpan Perubahan');
    await sleep(700);
    ok(`${tag} simpan → dialog harga modal`, (await text()).includes('Harga modal lebih mahal dari harga jual'));
    await layout(`${tag} dialog modal`);
    await press('Periksa lagi', 'button', true);
    await sleep(400);

    // Harga berubah 10 kali lipat (salah ketik angka nol, Log Q-101 e) → konfirmasi, tidak langsung tersimpan
    await press('Harga Jual');
    await sleep(500);
    await keys(['Kosongkan', '2', '8', '0', '0', '0', '0']);
    await press('Simpan Perubahan');
    await sleep(700);
    t = await text();
    ok(`${tag} harga 10× lipat → konfirmasi "Harga berubah jauh"`, t.includes('Harga berubah jauh') && t.includes('Harga Jual baru Rp280.000/kg jauh lebih mahal dari sebelumnya Rp28.000/kg (10 kali lipat).'));
    await press('Periksa lagi', 'button', true);
    await sleep(400);
    // Harga turun 10× (nol kurang satu) sekaligus di bawah modal → satu dialog berisi keduanya (digabung 05/11/2026)
    await press('Harga Jual');
    await sleep(500);
    await keys(['Kosongkan', '2', '8', '0', '0']);
    await press('Simpan Perubahan');
    await sleep(700);
    t = await text();
    ok(
      `${tag} harga 1/10 + di bawah modal → satu dialog gabungan`,
      t.includes('Harga berubah jauh') && t.includes('Produk ini dijual rugi.') && t.includes('sengaja dijual rugi (misalnya cuci gudang), perubahan tetap') && !t.includes('Harga modal lebih mahal dari harga jual'),
    );
    await press('Periksa lagi', 'button', true);
    await sleep(400);

    // Ubah nama + harga → simpan → P-01 terbaru
    await press('Harga Jual');
    await sleep(500);
    await keys(['Kosongkan', '3', '2', '0', '0', '0']);
    await typeInto('Nama Produk', 'Telur Ayam Kampung');
    await press('Simpan Perubahan');
    await sleep(1800);
    t = await text();
    ok(`${tag} simpan → kembali ke P-01 + pesan`, page.url().endsWith('/p01') && t.includes('Perubahan produk Telur Ayam Kampung disimpan.'), page.url().replace(BASE, ''));
    ok(`${tag} P-01 langsung menampilkan nama & harga baru`, t.includes('Telur Ayam Kampung') && t.includes('Rp32.000/kg') && !t.split('\n').some((l) => l.trim() === 'Telur Ayam'), JSON.stringify(t.split('\n').filter((l) => /Telur|32\.000|28\.000/.test(l))));

    // Nama dipakai produk lain → error
    await openEdit('Gula Pasir');
    await typeInto('Nama Produk', 'telur ayam  KAMPUNG');
    await press('Simpan Perubahan');
    await sleep(600);
    ok(`${tag} nama produk lain → error`, (await text()).includes('Nama ini sudah dipakai produk lain. Pakai nama lain.'));
    await layout(`${tag} P-06 error`);
    // Kembali dengan perubahan → konfirmasi
    await press('Kembali');
    await sleep(800);
    ok(`${tag} kembali dengan perubahan → "Keluar tanpa menyimpan?"`, (await text()).includes('Keluar tanpa menyimpan?') && (await text()).includes('Perubahan produk ini belum disimpan'));
    await press('Keluar', 'button', true);
    await sleep(1500);
    ok(`${tag} [Keluar] → P-01, Gula Pasir tetap`, page.url().endsWith('/p01') && (await text()).includes('Gula Pasir'));

    // Produk stok 0 (belum pernah ada stok): satuan bisa diubah, Stok Minimum dikosongkan
    await openEdit('Indomie Goreng');
    t = await text();
    ok(`${tag} stok 0 → satuan bisa dipilih, harga modal "—" + keterangan`, !t.includes('Tidak bisa diubah karena') && t.includes('Belum ada stok. Harga modal terbentuk setelah stok masuk.'));
    await press('berat', 'radio');
    await sleep(500);
    ok(`${tag} ganti satuan → Stok Minimum dikosongkan + pesan`, (await text()).includes('Stok Minimum dikosongkan'));
    await press('Kembali');
    await sleep(800);
    await press('Keluar', 'button', true);
    await sleep(1500);

    // Pratinjau P-06 tanpa id → produk pertama
    await page.goto(`${BASE}/p06`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    ok(`${tag} /p06 tanpa id → produk pertama (Air Mineral)`, (await inputValue('Nama Produk')) === 'Air Mineral 600 ml');
    await page.close();
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();

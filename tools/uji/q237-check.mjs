// Beberapa kelompok belanja berjalan (Log Q-237), 393 & 360 × Klasik & Modern: kelompok "Pasar Induk" lalu kelompok baru
// tanpa tempat ("Toko belum ditulis"); pilihan kelompok di tab Sedang Belanja; barang tidak didapat di Pasar Induk
// dipindah ke kelompok lain lewat Mulai Belanja. Tata letak diperiksa, gambar di shots/q237-*. Pakai: node q237-check.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (label, cond, extra = '') => {
  if (!cond) fails.push(label);
  console.log(`${cond ? 'OK   ' : 'GAGAL'} ${label}${extra ? ` (${extra})` : ''}`);
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
    // Tekan elemen berlabel awalan `l` yang terlihat (yang terakhir = halaman paling atas)
    const press = (l) =>
      page.evaluate((l) => {
        const all = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || '').replace(/\u2060/g, '').startsWith(l));
        all.at(-1)?.click();
        return all.length > 0;
      }, l);
    const layout = async (name) => {
      await page.evaluate(checker);
      const res = await page.evaluate((n) => window.__layoutCheck(n), name);
      ok(`tata letak ${res}`, res.endsWith(': OK'));
    };
    const groups = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.shoppingSessions') || '[]').filter((s) => s.status === 'SEDANG'));
    const items = () => page.evaluate(() => JSON.parse(localStorage.getItem('db.shoppingItems') || '[]'));
    // Dua produk Stok Menipis berikutnya (yang belum di Rencana / belanja) → Rencana. [Pilih semua] dilewati: dulu kelompok
    // pertama membawa semua produk dan kelompok kedua memasukkan produk yang sama lagi, padahal produk yang sedang
    // dibelanjakan kini tidak bisa direncanakan lagi (Log Q-305)
    const planTwo = async () => {
      await page.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
      await sleep(900);
      let n = 0;
      for (const box of await page.$$('[role=checkbox]')) {
        if (n >= 2) break;
        if (await box.evaluate((e) => e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length > 0 && !/^Pilih semua|Sudah ada di Rencana Belanja|Sedang dibelanjakan|belum masuk stok/.test(e.getAttribute('aria-label') || ''))) {
          await box.click();
          n++;
          await sleep(150);
        }
      }
      await press('Masukkan ke Rencana Belanja');
      await sleep(700);
      await page.goto(`${BASE}/r01?tab=rencana`, { waitUntil: 'networkidle0' });
      await sleep(900);
      await press('Mulai Belanja');
      await sleep(1200);
    };

    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await sleep(800);
    await press('Isi 13 produk contoh');
    await sleep(800);

    // 1. Kelompok pertama: Pasar Induk
    await planTwo();
    const input = (await page.$$('input')).at(-1);
    await input.click();
    await input.type('Pasar Induk');
    await press('Mulai Belanja');
    await sleep(1500);
    ok(`${tag} kelompok 1 "Pasar Induk" berjalan`, (await groups()).length === 1 && (await text()).includes('Pasar Induk'));
    // Banyak produk tiap kelompok dibaca dari data (kotak centang pertama Stok Menipis bisa "pilih semua")
    const count = async (id) => (await items()).filter((i) => i.sessionId === id).length;
    const n1 = await count((await groups())[0].id);

    // 2. Kelompok kedua tanpa tempat: halaman Mulai Belanja menawarkan tujuan; bawaan Belanja baru
    await planTwo();
    let t = await text();
    ok(`${tag} Mulai Belanja: pilihan "Masukkan ke" (Belanja baru + Pasar Induk)`, t.includes('Masukkan ke') && t.includes('Belanja baru') && t.includes(`Sedang berjalan · ${n1} produk`));
    await layout(`r05 tujuan ${tag}`);
    await page.screenshot({ path: `shots/q237-mulai-${mode}-${w}.png` });
    // Kelompok kedua hanya membawa produk terakhir (sisanya tetap di Rencana), supaya ada barang Pasar Induk yang bisa dipindah
    const planBoxes = await page.$$('[role=checkbox]');
    for (const box of planBoxes.slice(0, -1)) await box.click();
    await sleep(300);
    await press('Mulai Belanja');
    await sleep(1500);
    t = await text();
    const [g1, g2] = await groups();
    const n2 = await count(g2.id);
    ok(`${tag} kelompok 2 tanpa tempat → "Toko belum ditulis"; pilihan kelompok tampil`, (await groups()).length === 2 && t.includes(`Toko belum ditulis (${n2})`) && t.includes(`Pasar Induk (${n1})`));
    await layout(`r03 dua kelompok ${tag}`);
    await page.screenshot({ path: `shots/q237-sedang-${mode}-${w}.png` });

    // 3. Pasar Induk: produk pertama tidak didapat → pindah ke Toko belum ditulis lewat Mulai Belanja
    await press('Pasar Induk (');
    await sleep(900);
    // Barang Pasar Induk yang produknya belum ada di kelompok kedua (satu produk sekali per kelompok)
    const inG2 = new Set((await items()).filter((i) => i.sessionId === g2.id).map((i) => i.productId));
    const first = (await items()).find((i) => i.sessionId === g1.id && !inG2.has(i.productId));
    const firstName = await page.evaluate((pid) => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.id === pid)?.name, first.productId);
    await press(`Tidak dapat ${firstName}`);
    await sleep(800);
    // Rencana dikosongkan (data uji menaruh produk yang sama di Rencana), supaya yang dicentang hanya barang pindahan
    await page.evaluate(() => localStorage.setItem('db.shoppingPlan', JSON.stringify(JSON.parse(localStorage.getItem('db.shoppingPlan') || '[]').map((r) => ({ ...r, archivedAt: r.archivedAt ?? 'x' })))));
    await page.goto(`${BASE}/r01?tab=rencana`, { waitUntil: 'networkidle0' });
    await sleep(900);
    await press('Mulai Belanja');
    await sleep(1200);
    await press('Toko belum ditulis');
    await sleep(500);
    t = await text();
    ok(`${tag} tujuan kelompok berjalan: tanpa kolom tempat, ada "Tidak didapat di belanja lain"`, !t.includes('Tempat belanja (tidak wajib)') && t.includes('Tidak didapat di belanja lain') && t.includes(`Tidak didapat di Pasar Induk`));
    await press(firstName);
    await sleep(300);
    await layout(`r05 pindah ${tag}`);
    await page.screenshot({ path: `shots/q237-pindah-${mode}-${w}.png` });
    await press('Tambahkan ke belanja');
    await sleep(1500);
    const all = await items();
    const moved = all.find((i) => i.id === first.id);
    ok(`${tag} barang pindah ke Toko belum ditulis, didapat lagi; Pasar Induk tinggal 1`, moved?.sessionId === g2.id && !moved.notObtained && all.filter((i) => i.sessionId === g1.id).length === n1 - 1, firstName);
    ok(`${tag} kembali di tab Sedang Belanja, kelompok tujuan`, page.url().includes('tab=sedang') && page.url().includes(`kelompok=${g2.id}`) && (await text()).includes(`Toko belum ditulis (${n2 + 1})`));
    await ctx.close();
  }
}
await browser.close();
console.log(fails.length ? `\n${fails.length} GAGAL` : '\nSemua OK');

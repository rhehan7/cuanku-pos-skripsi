// Log Q-286 A–D: pembanding UAT Klasik (header ikon ←, dialog simpan, grid berfoto, ✕ di kolom), 393 & 360.
// Setiap pembanding dipasang lewat halaman Pembanding UAT, lalu dicek di halamannya; versi sekarang dikembalikan sesudahnya.
// Pakai: node q286-check.mjs → shots/q286-*.png
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond ? '' : ' ' + info));
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const press = (label, exact = false) =>
  page.evaluate(
    (l, exact) => {
      const all = [...document.querySelectorAll('[role=button]')].filter((e) => {
        const a = (e.getAttribute('aria-label') || e.innerText || '').trim();
        return e.getClientRects().length && (exact ? a === l : a.startsWith(l));
      });
      all.at(-1)?.click();
      return all.length > 0;
    },
    label,
    exact,
  );
const has = async (s) => (await page.evaluate(() => document.body.innerText)).includes(s);
const layout = async (name) => {
  await page.evaluate(checker);
  const res = await page.evaluate((n) => window.__layoutCheck(n), name);
  ok(`tata letak ${res}`, res.endsWith(': OK'));
};
// Pilih satu versi di halaman Pembanding UAT (memasang pilihannya lalu membuka halamannya)
const choose = async (label) => {
  await page.goto(`${BASE}/uat`, { waitUntil: 'networkidle0' });
  await sleep(900);
  const found = await press(label);
  await sleep(1300);
  return found;
};

await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await press('Isi 13 produk contoh');
await sleep(800);

for (const w of [393, 360]) {
  await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const tag = `@${w}`;

  // A. Header: Kembali ikon ← saja
  ok(`${tag} A: pilih "ikon ← saja"`, await choose('Pembanding A: ikon ← saja'));
  const back = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[aria-label=Kembali]')].find((e) => e.getClientRects().length);
    const r = b?.getBoundingClientRect();
    return { text: (b?.innerText || '').trim(), w: r?.width, h: r?.height };
  });
  ok(`${tag} A: Kembali tanpa tulisan, 48 dp, Klasik`, !back.text.includes('Kembali') && back.w >= 47 && back.h >= 47 && (await page.evaluate(() => localStorage.getItem('setting.tampilan'))) !== 'modern', JSON.stringify(back));
  await layout(`A header ikon ${tag}`);
  if (w === 393) await page.screenshot({ path: 'shots/q286-a.png' });
  await choose('Versi sekarang: ← dengan tulisan');
  ok(`${tag} A: versi sekarang → tulisan Kembali kembali`, await page.evaluate(() => [...document.querySelectorAll('[aria-label=Kembali]')].some((e) => e.getClientRects().length && e.innerText.includes('Kembali'))));

  // D. ✕ di kolom jumlah/uang: tampil hanya bila berisi; menekannya mengosongkan
  ok(`${tag} D: pilih "ditambah ✕ di kolom"`, await choose('Pembanding A: ditambah ✕'));
  const noX = !(await page.evaluate(() => !!document.querySelector('[aria-label^="Kosongkan "]')));
  await press('Stok Saat Ini');
  await sleep(700);
  for (const k of ['1', '2']) {
    await page.evaluate((k) => [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || e.innerText || '').trim() === k).at(-1)?.click(), k);
    await sleep(120);
  }
  await press('Tutup keypad', true);
  await sleep(600);
  const xShown = await page.evaluate(() => [...document.querySelectorAll('[aria-label="Kosongkan Stok Saat Ini"]')].some((e) => e.getClientRects().length));
  ok(`${tag} D: ✕ tidak ada saat kosong, muncul setelah diisi 12`, noX && xShown);
  await layout(`D kolom ✕ ${tag}`);
  if (w === 393) await page.screenshot({ path: 'shots/q286-d.png' });
  await press('Kosongkan Stok Saat Ini', true);
  await sleep(500);
  const after = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Stok Saat Ini:"]')].find((e) => e.getClientRects().length)?.getAttribute('aria-label'));
  ok(`${tag} D: ✕ mengosongkan kolom`, /Stok Saat Ini: 0 /.test(after || ''), String(after));
  const nested = await page.evaluate(() => document.querySelectorAll('[role=button] [role=button], button button').length);
  ok(`${tag} D: ✕ bukan tombol di dalam tombol`, nested === 0, String(nested));
  await choose('Versi sekarang: [Kosongkan] di keypad');

  // C. Catat Transaksi Klasik grid 2 kolom berfoto
  ok(`${tag} C: pilih "grid 2 kolom berfoto"`, await choose('Pembanding A: grid 2 kolom'));
  const tops = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && /, Stok: /.test(e.getAttribute('aria-label') || ''));
    return cards.slice(0, 4).map((c) => Math.round(c.getBoundingClientRect().top));
  });
  ok(`${tag} C: dua kartu sebaris`, tops.length >= 2 && tops[0] === tops[1], JSON.stringify(tops));
  await layout(`C grid ${tag}`);
  if (w === 393) await page.screenshot({ path: 'shots/q286-c.png' });
  await choose('Versi sekarang: daftar 1 kolom');

  // B. Dialog ringkasan sebelum menyimpan Tunai
  ok(`${tag} B: pilih "dialog ringkasan dulu"`, await choose('Pembanding A: dialog ringkasan'));
  await page.evaluate(() => {
    const ps = JSON.parse(localStorage.getItem('db.products'));
    const p = ps.find((x) => x.name === 'Kopi ABC Susu');
    localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: p.id, qty: 2, mode: 'sisa' }], updatedAt: new Date().toISOString() }));
  });
  await page.goto(`${BASE}/t01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  await press('Lihat Keranjang', true);
  await sleep(1200);
  await press('Lanjut Bayar', true);
  await sleep(1200);
  await press('Uang Pas', true);
  await sleep(300);
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('db.transactions') || '[]').length);
  await press('Simpan Transaksi', true);
  await sleep(900);
  const dialog = (await has('Simpan transaksi?')) && (await has('Uang diterima')) && (await has('Kembalian'));
  const notYet = (await page.evaluate(() => JSON.parse(localStorage.getItem('db.transactions') || '[]').length)) === before;
  ok(`${tag} B: Simpan Transaksi → dialog ringkasan, belum tersimpan`, dialog && notYet);
  await layout(`B dialog ${tag}`);
  if (w === 393) await page.screenshot({ path: 'shots/q286-b.png' });
  await press('Simpan', true);
  await sleep(1500);
  const saved = (await page.evaluate(() => JSON.parse(localStorage.getItem('db.transactions') || '[]').length)) === before + 1;
  ok(`${tag} B: [Simpan] di dialog → tersimpan, Layar Nota`, saved && page.url().includes('/t10'), page.url());
  await choose('Versi sekarang: langsung tersimpan');
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');

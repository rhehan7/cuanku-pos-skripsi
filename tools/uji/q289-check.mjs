// Log Q-289 F & H: pembanding UAT ukuran huruf Besar + hapus barang Keranjang ditanya dulu, 393 & 360 (Klasik).
// Pakai: node q289-check.mjs → shots/q289-*.png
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
const layout = async (name) => {
  await page.evaluate(checker);
  const res = await page.evaluate((n) => window.__layoutCheck(n), name);
  ok(`tata letak ${res}`, res.endsWith(': OK'));
};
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
const cartItems = () => page.evaluate(() => JSON.parse(localStorage.getItem('transaksi.keranjang') || '{"items":[]}').items.length);

for (const w of [393, 360]) {
  await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const tag = `@${w}`;
  // F. Ukuran huruf Besar
  ok(`${tag} F: pilih "huruf Besar"`, await choose('Pembanding A: huruf Besar'));
  ok(`${tag} F: ukuran huruf Besar terpasang, Catat Transaksi`, page.url().includes('/t01') && (await page.evaluate(() => localStorage.getItem('setting.ukuran-huruf'))) === 'besar');
  await layout(`F huruf Besar ${tag}`);
  if (w === 393) await page.screenshot({ path: 'shots/q289-f.png' });
  await choose('Versi sekarang: huruf Normal');
  ok(`${tag} F: versi sekarang → Normal`, (await page.evaluate(() => localStorage.getItem('setting.ukuran-huruf'))) === 'normal');

  // H. Hapus barang ditanya dulu
  ok(`${tag} H: pilih "ditanya dulu"`, await choose('Pembanding A: ditanya dulu'));
  await page.evaluate(() => {
    const ps = JSON.parse(localStorage.getItem('db.products'));
    const id = (n) => ps.find((p) => p.name === n).id;
    localStorage.setItem('transaksi.keranjang', JSON.stringify({ items: [{ productId: id('Kopi ABC Susu'), qty: 2, mode: 'sisa' }, { productId: id('Gula Pasir'), qty: 500, mode: 'sisa' }], updatedAt: new Date().toISOString() }));
  });
  await page.goto(`${BASE}/t05`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => e.getClientRects().length && /^Hapus/.test((e.getAttribute('aria-label') || e.innerText || '').trim()))?.click());
  await sleep(800);
  const asked = (await page.evaluate(() => document.body.innerText)).includes('Hapus barang ini?');
  ok(`${tag} H: [Hapus] → "Hapus barang ini?", belum terhapus`, asked && (await cartItems()) === 2);
  if (w === 393) await page.screenshot({ path: 'shots/q289-h.png' });
  await press('Hapus', true);
  await sleep(900);
  ok(`${tag} H: [Hapus] di dialog → terhapus`, (await cartItems()) === 1);
  await choose('Versi sekarang: langsung terhapus');
  await page.goto(`${BASE}/t05`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => e.getClientRects().length && /^Hapus/.test((e.getAttribute('aria-label') || e.innerText || '').trim()))?.click());
  await sleep(900);
  ok(`${tag} H: versi sekarang → langsung terhapus`, (await cartItems()) === 0);
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');

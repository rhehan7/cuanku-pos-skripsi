// Log Q-281/Q-282: pita tanggal bersudut bulat menyatu dengan daftarnya (Rincian Penyesuaian, Riwayat, Daftar Pembayaran)
// + label "Pilih sendiri". Pakai: node q282-shots.mjs → shots/q282-<halaman>-<mode>-<lebar>.png + cek tata letak
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
const click = (prefix) =>
  page.evaluate((p) => {
    const all = [...document.querySelectorAll('[role=button]')].filter((e) => e.getClientRects().length && (e.getAttribute('aria-label') || e.innerText || '').trim().startsWith(p));
    all.at(-1)?.click();
    return all.length > 0;
  }, prefix);

await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi 13 produk contoh');
await sleep(800);
await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi transaksi contoh');
await sleep(1500);
// Penyesuaian stok contoh: dua hari berbeda (rusak hari ini, koreksi kemarin), langsung di data pratinjau web
await page.evaluate(() => {
  const products = JSON.parse(localStorage.getItem('db.products') || '[]');
  const adj = JSON.parse(localStorage.getItem('db.stockAdjustments') || '[]');
  const now = Date.now();
  const mk = (p, i, ago, reason) => ({
    ...adj.find((a) => a.productId === p.id),
    id: `uji-q282-${i}`,
    productId: p.id,
    reason,
    status: 'VALID',
    qty: 1,
    direction: 'SUB',
    valueDelta: -500000,
    note: null,
    createdAt: new Date(now - ago).toISOString(),
  });
  localStorage.setItem('db.stockAdjustments', JSON.stringify([...adj, mk(products[0], 1, 3600e3, 'BARANG_RUSAK'), mk(products[1], 2, 26 * 3600e3, 'KOREKSI_STOK'), mk(products[2], 3, 27 * 3600e3, 'BARANG_HILANG')]));
});
const ROUTES = [
  ['penyesuaian', '/l04?jenis=penyesuaian&p=minggu-ini'],
  ['riwayat', '/t12?periode=minggu-ini'],
  ['pembayaran', '/l08?akun=TUNAI&macam=cicilan&p=minggu-ini'],
];
const fails = [];
for (const w of [393, 360]) {
  for (const mode of ['klasik', 'modern']) {
    await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    for (const [name, route] of ROUTES) {
      await page.goto(BASE + route, { waitUntil: 'networkidle0' });
      await sleep(1200);
      await page.evaluate(checker);
      const res = await page.evaluate((n) => window.__layoutCheck(n), `${name} ${mode} @${w}`);
      if (!res.endsWith(': OK')) fails.push(res);
      await page.screenshot({ path: `shots/q282-${name}-${mode}-${w}.png` });
    }
  }
}
await browser.close();
console.log(fails.length ? fails.join('\n') + `\n${fails.length} GAGAL` : 'Semua OK');

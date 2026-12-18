// Animasi "masuk keranjang" (Log Q-358): potret beberapa saat setelah [Tambah ke Keranjang] kembali ke Catat Transaksi.
// Pakai: node q358-shots.mjs  → shots/q358-<mode>-<n>.png + letak lingkaran per potret
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const press = (l) => page.evaluate((l) => { const e = [...document.querySelectorAll('[aria-label]')].filter((e) => e.getClientRects().length).find((e) => (e.getAttribute('aria-label') || '').startsWith(l)); e?.click(); return !!e; }, l);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await press('Isi 13 produk contoh');
  await sleep(800);
  await page.goto(`${BASE}/t01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  for (const [round, name] of [[1, 'Kopi ABC Susu'], [2, 'Teh Botol']]) {
    await press(name);
    await sleep(1300);
    await press('2');
    await sleep(100);
    await press('Tambah ke Keranjang');
    const t0 = Date.now();
    const seen = [];
    for (let i = 0; i < 12; i++) {
      await sleep(60);
      const ball = await page.evaluate(() => {
        const icons = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).borderRadius === '18px' && d.getBoundingClientRect().width > 10 && d.getBoundingClientRect().width < 40);
        const b = icons.at(-1)?.getBoundingClientRect();
        return b ? `${Math.round(b.x + b.width / 2)},${Math.round(b.y + b.height / 2)}` : null;
      });
      seen.push(`${Date.now() - t0}ms:${ball ?? '-'}`);
      if (ball && round === 1 && i % 2 === 0) await page.screenshot({ path: `shots/q358-${mode}-${i}.png` });
    }
    const bar = await page.evaluate(() => { const e = [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && /^\d+ item/.test(d.textContent)); const r = e?.getBoundingClientRect(); return e ? `${e.textContent} @ y${Math.round(r.y + r.height / 2)}` : null; });
    console.log(mode, round, bar, '|', seen.join(' '));
  }
  await page.close();
}
await browser.close();

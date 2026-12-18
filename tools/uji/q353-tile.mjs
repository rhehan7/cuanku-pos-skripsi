// Ukur jarak tampak tile menu Dashboard (tepi → tinta) atas/bawah/kiri, dan kiri kartu ringkasan (Log Q-353)
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:8081';
const S = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
async function inkBox(page, clip) {
  const png = await page.screenshot({ clip, encoding: 'base64' });
  return page.evaluate(async (data, S) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const at = (x, y) => { const i = (y * c.width + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    const bg = at(2 * S, Math.floor(c.height / 2));
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const p = at(x, y); if (Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > 60) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    return { top: y0 / S, left: x0 / S, bottom: (c.height - 1 - y1) / S, right: (c.width - 1 - x1) / S };
  }, png, S);
}
for (const mode of ['klasik', 'modern']) {
  const page = await browser.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: S, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
  await sleep(1200);
  // Tile = tombol berlabel "Catat Transaksi"; diukur di dalam bingkai (3 dp dari tepi supaya garis tepi/bayangan tidak ikut)
  const tile = await page.evaluate(() => {
    const el = [...document.querySelectorAll('[role="button"]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Catat Transaksi'));
    el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height };
  });
  await sleep(300);
  const t2 = await page.evaluate(() => {
    const el = [...document.querySelectorAll('[role="button"]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Catat Transaksi'));
    const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height };
  });
  const ins = 3;
  const r = await inkBox(page, { x: t2.x + ins, y: t2.y + ins, width: t2.width - 2 * ins, height: t2.height - 2 * ins - (mode === 'klasik' ? 6 : 0) });
  console.log(mode, 'tile', JSON.stringify(t2), 'tinta dari tepi:', Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +(v + ins).toFixed(1)])));
  await page.close();
}
await browser.close();

// ⚙ Pengaturan Dashboard (Modern): ujung atas gambar ⚙ vs garis atas huruf "T" nama toko (Log Q-360)
import puppeteer from 'puppeteer-core';
const S = 4;
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 780, deviceScaleFactor: S, isMobile: true, hasTouch: true });
await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.setItem('setting.tampilan', 'modern'));
await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 1200));
const png = await page.screenshot({ clip: { x: 0, y: 0, width: 393, height: 110 }, encoding: 'base64' });
await page.screenshot({ clip: { x: 0, y: 0, width: 393, height: 110 }, path: 'shots/q360-modern.png' });
const res = await page.evaluate(async (data, S) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const dark = (x, y) => { const i = (y * c.width + x) * 4; return px[i] + px[i + 1] + px[i + 2] < 250; };
  const top = (x0, x1) => { for (let y = 0; y < c.height; y++) for (let x = x0; x < x1; x++) if (dark(x, y)) return y / S; return null; };
  const bottomOf = (x0, x1) => { for (let y = c.height - 1; y >= 0; y--) for (let x = x0; x < x1; x++) if (dark(x, y)) return y / S; return null; };
  // Huruf T: 16–30 dp dari kiri; ⚙: 330–380 dp
  let right = null;
  for (let x = c.width - 1; x >= 330 * S && right === null; x--) for (let y = 0; y < 80 * S; y++) if (dark(x, y)) { right = x / S; break; }
  return { T: top(16 * S, 28 * S), gear: top(330 * S, 393 * S), gearBottom: bottomOf(330 * S, 393 * S), gearRight: right };
}, png, S);
console.log(JSON.stringify(res));
const box = await page.evaluate(() => { const e = document.querySelector('[aria-label="Pengaturan Toko"]'); const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
console.log('bidang tekan', JSON.stringify(box));
const cardRight = await page.evaluate(() => { const h = [...document.querySelectorAll('*')].filter((e) => e.textContent.replace(/⁠/g, '') === 'Ringkasan hari ini').at(-1); let el = h; while (el && (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' || el.getBoundingClientRect().height < 100)) el = el.parentElement; return el.getBoundingClientRect().right; });
console.log('tepi kanan kartu', cardRight);
await browser.close();

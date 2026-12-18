// Contoh petunjuk di Pengaturan Toko (Log Q-398): buka contoh, potret, ganti satuan ke gram, potret lagi; 393 dan 360, Klasik + Modern
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const mode of ['klasik', 'modern'])
for (const width of [393, 360]) {
  const page = await browser.newPage();
  await page.setViewport({ width, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' });
  await sleep(1200);
  const toggle = await page.$(mode === 'modern' ? '[aria-label^="Petunjuk penggunaan."]' : '[aria-label="Lihat contoh petunjuk"]');
  await toggle.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await toggle.click();
  await sleep(800);
  const box = await toggle.boundingBox();
  const clip = { x: 0, y: Math.max(0, box.y - (mode === 'klasik' ? 170 : 10)), width, height: mode === 'klasik' ? 470 : 300 };
  await page.screenshot({ path: `shots/q398-${mode}-${width}-kg.png`, clip });
  await (await page.$('[aria-label="gram"]')).click();
  await sleep(600);
  await page.screenshot({ path: `shots/q398-${mode}-${width}-gram.png`, clip });
  await (await page.$('[aria-label="Mengerti, tutup petunjuk"]')).click();
  await sleep(500);
  const closed = await page.$('[aria-label="Mengerti, tutup petunjuk"]');
  console.log(mode, width, 'tertutup lewat Mengerti:', !closed, 'lebar halaman:', await page.evaluate(() => document.documentElement.scrollWidth));
  await page.close();
}
await browser.close();

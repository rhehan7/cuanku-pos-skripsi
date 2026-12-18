// Bagian PIN pemilik di Pengaturan Toko (Log Q-409): keadaan mati, Klasik + Modern 393
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const mode of ['klasik', 'modern']) {
  const page = await browser.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' });
  await sleep(1500);
  const head = await page.evaluateHandle(() => [...document.querySelectorAll('[role=heading]')].find((e) => e.textContent === 'PIN pemilik'));
  await head.evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await sleep(500);
  const box = await head.boundingBox();
  await page.screenshot({ path: `shots/q409-${mode}.png`, clip: { x: 0, y: box.y - 8, width: 393, height: 260 } });
  await page.close();
}
await browser.close();

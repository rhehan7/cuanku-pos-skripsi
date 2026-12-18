// Judul "Ringkasan hari ini" di luar kartu ringkasan Dashboard (Log Q-416): Klasik + Modern 393, bagian atas Dashboard
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const mode of ['klasik', 'modern']) {
  const page = await browser.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' });
  await sleep(1500);
  await page.screenshot({ path: `shots/q416-${mode}.png`, clip: { x: 0, y: 0, width: 393, height: 520 } });
  await page.close();
}
await browser.close();

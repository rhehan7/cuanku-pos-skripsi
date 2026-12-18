// Dialog "Cadangan mana yang aman?" (Log Q-403): Klasik + Modern di 360 dp
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const [mode, width] of [['klasik', 360], ['modern', 360], ['modern', 600]]) {
  const page = await browser.newPage();
  await page.setViewport({ width, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8081/b01', { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto('http://localhost:8081/b01', { waitUntil: 'networkidle0' });
  await sleep(1200);
  // Istilah per mode (Log Q-470)
  await (await page.$(`[aria-label="${mode === 'modern' ? 'Backup' : 'Cadangan'} mana yang aman?"]`)).click();
  await sleep(800);
  await page.screenshot({ path: `shots/q403-dialog-${mode}-${width}.png` });
  await page.close();
}
await browser.close();

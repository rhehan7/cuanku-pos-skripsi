// Pengaturan Toko dengan kartu per kelompok (Log Q-407): 393 Klasik + Modern, satu halaman penuh
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const mode of ['klasik', 'modern']) {
  const page = await browser.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto('http://localhost:8081/u02', { waitUntil: 'networkidle0' });
  await sleep(1500);
  await page.screenshot({ path: `shots/q407-${mode}-1.png` });
  await page.evaluate(() => { for (const d of document.querySelectorAll('div')) if (d.scrollHeight > d.clientHeight + 5 && d.getClientRects().length) d.scrollTop = 1500; });
  await sleep(600);
  await page.screenshot({ path: `shots/q407-${mode}-2.png` });
  await page.close();
}
await browser.close();

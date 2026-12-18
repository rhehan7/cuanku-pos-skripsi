// Halaman Backup: status satu kalimat + tautan hijau (Log Q-425): Klasik + Modern 393, bagian atas Dashboard
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const mode of ['klasik', 'modern']) {
  const page = await browser.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8081/b01', { waitUntil: 'networkidle0' });
  await page.evaluate((m) => {
    localStorage.setItem('setting.tampilan', m);
    // Riwayat contoh: salinan di Google Drive hari ini, supaya status berisi kapan + di mana
    localStorage.setItem('cadangan.riwayat', JSON.stringify([{ at: new Date().toISOString(), place: 'drive', isAuto: true }]));
  }, mode);
  await page.goto('http://localhost:8081/b01', { waitUntil: 'networkidle0' });
  await sleep(1500);
  await page.screenshot({ path: `shots/q425-${mode}.png`, clip: { x: 0, y: 0, width: 393, height: 520 } });
  await page.close();
}
await browser.close();

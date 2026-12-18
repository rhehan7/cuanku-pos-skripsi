// Reproduksi bug pemilik 28/11/2026: Dashboard digulir ke bawah → tile Pengaturan Toko → gulir ke paling bawah → Kembali.
// Dicatat: posisi gulir Dashboard dibanding batas maksimumnya (lebih = ruang kosong di bawah tile).
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const mode of ['klasik', 'modern']) {
  const page = await browser.newPage();
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' });
  await sleep(1500);
  // Tandai penggulir Dashboard
  await page.evaluate(() => {
    const d = [...document.querySelectorAll('div')].find((x) => x.scrollHeight > x.clientHeight + 5 && x.getClientRects().length && getComputedStyle(x).overflowY !== 'visible');
    d.dataset.dash = '1';
    d.scrollTop = d.scrollHeight;
  });
  await sleep(500);
  const dash = () => page.evaluate(() => { const d = document.querySelector('[data-dash]'); return { top: Math.round(d.scrollTop), max: d.scrollHeight - d.clientHeight, h: d.scrollHeight }; });
  console.log(mode, 'sebelum', JSON.stringify(await dash()));
  await (await page.$('[aria-label^="Pengaturan Toko"]')).click();
  await sleep(1500);
  await page.evaluate(() => { for (const d of document.querySelectorAll('div')) if (!d.dataset.dash && d.scrollHeight > d.clientHeight + 5 && d.getClientRects().length) d.scrollTop = d.scrollHeight; });
  await sleep(800);
  console.log(mode, 'saat di Pengaturan', JSON.stringify(await dash()));
  await page.goBack();
  await sleep(300);
  console.log(mode, 'setelah kembali 0,3 dtk', JSON.stringify(await dash()));
  await sleep(1500);
  console.log(mode, 'setelah kembali 1,8 dtk', JSON.stringify(await dash()));
  await page.close();
}
await browser.close();

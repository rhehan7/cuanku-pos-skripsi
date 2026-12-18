// Cek layar pratinjau U-04/U-05 di dua ukuran, kedua mode; tekan contoh toast.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.setDefaultNavigationTimeout(180000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
for (const [w, h] of [[393, 780], [360, 800]]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const mode of ['Klasik', 'Modern']) {
    await page.goto('http://localhost:8081/u04', { waitUntil: 'networkidle0' });
    await sleep(1000);
    await page.evaluate((m) => [...document.querySelectorAll('[role=radio]')].find((e) => (e.getAttribute('aria-label') || '').startsWith(m))?.click(), mode);
    await sleep(500);
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${mode} U-04/05 @${w}x${h}`));
    for (const label of ['Contoh: 1 fitur berubah', 'Contoh: 3 fitur atau lebih']) {
      await page.evaluate((l) => [...document.querySelectorAll('[role=button]')].find((e) => e.getAttribute('aria-label') === l)?.click(), label);
      await sleep(600);
      const toast = await page.evaluate(() => [...document.querySelectorAll('[role=alert]')].map((e) => e.innerText.trim()).find((t) => t.startsWith('Pengaturan fitur')) ?? 'TIDAK ADA TOAST');
      out.push(`  ${label} → ${toast}`);
    }
    await page.screenshot({ path: `shots/u04-${mode.toLowerCase()}-${w}.png` });
    await page.evaluate(() => window.scrollTo(0, 0));
    const sc = await page.evaluate(() => [...document.querySelectorAll('div')].find((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight));
    await page.evaluate(() => {
      const s = [...document.querySelectorAll('div')].find((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight);
      if (s) s.scrollTop = s.scrollHeight;
    });
    await sleep(400);
    await page.screenshot({ path: `shots/u04-${mode.toLowerCase()}-${w}-bawah.png` });
    void sc;
  }
}
console.log(out.join('\n'));
await browser.close();

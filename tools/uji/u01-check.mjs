// Cek Ringkasan hari ini U-01: bentuk baris (B) atau bertumpuk (C), kedua baris harus sama; plus cek tata letak.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.setDefaultNavigationTimeout(120000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
for (const [w, h, font] of [[393, 780, 'normal'], [360, 800, 'normal'], [320, 640, 'normal'], [360, 800, 'besar'], [360, 800, 'sangat-besar']]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' });
  await page.evaluate((f) => localStorage.setItem('setting.ukuran-huruf', f), font);
  for (const mode of ['Klasik', 'Modern']) {
    await page.goto('http://localhost:8081/u01', { waitUntil: 'networkidle0' });
    await sleep(1000);
    await page.evaluate((m) => [...document.querySelectorAll('[role=radio]')].find((e) => (e.getAttribute('aria-label') || '').startsWith(m))?.click(), mode);
    await sleep(800);
    await page.evaluate(checker);
    const layout = await page.evaluate((n) => window.__layoutCheck(n), `${mode} ${w}x${h} ${font}`);
    const shape = await page.evaluate(() => {
      const leaf = (txt) => [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && d.innerText.trim() === txt);
      const valueOf = (lab) => lab.parentElement.children[1];
      return ['Penjualan', 'Jumlah transaksi'].map((t) => {
        const l = leaf(t).getBoundingClientRect();
        const v = valueOf(leaf(t)).getBoundingClientRect();
        return v.top >= l.bottom - 1 ? `C (angka di kiri ${Math.round(v.left - l.left) === 0 ? 'rata' : 'TIDAK rata'})` : 'B';
      });
    });
    out.push(`${layout} | Penjualan: ${shape[0]}, Jumlah transaksi: ${shape[1]} → ${shape[0] === shape[1] ? 'seragam' : 'CAMPUR (GAGAL)'}`);
    await page.screenshot({ path: `shots/u01-${mode.toLowerCase()}-${w}-${font}.png`, clip: { x: 0, y: 0, width: w, height: 460 } });
    // Tautan "Lihat transaksi hari ini" (menggantikan "Lihat laporan hari ini", Log Q-168) membuka Riwayat Transaksi
    if (w === 393) {
      // Tautan "Lihat transaksi hari ini" tepat di bawah Jumlah transaksi, ujung tulisannya rata kanan dengan angkanya
      // (pemilik 19/11/2026, Log Q-302)
      const link = await page.evaluate(() => {
        const leaf = (txt) => [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && d.innerText.trim() === txt);
        const value = leaf('Jumlah transaksi')?.parentElement.children[1]?.getBoundingClientRect();
        const btn = [...document.querySelectorAll('[role=button]')].find((e) => e.getAttribute('aria-label') === 'Lihat transaksi');
        const text = btn && [...btn.querySelectorAll('div')].find((d) => d.children.length === 0 && d.innerText.trim() === 'Lihat transaksi')?.getBoundingClientRect();
        return value && text ? { below: text.top >= value.bottom - 0.5, rightGap: Math.round(value.right - text.right) } : null;
      });
      out.push(`${mode}: tautan transaksi di bawah Jumlah transaksi, rata kanan ${link && link.below && Math.abs(link.rightGap) <= 30 ? 'OK' : `GAGAL (${JSON.stringify(link)})`}`);
      await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => e.getAttribute('aria-label') === 'Lihat transaksi')?.click());
      await sleep(1300);
      out.push(`${mode}: [Lihat transaksi hari ini] → Riwayat ${page.url().endsWith('/t12') ? 'OK' : `GAGAL (${page.url()})`}`);
    }
  }
}
console.log(out.join('\n'));
await browser.close();

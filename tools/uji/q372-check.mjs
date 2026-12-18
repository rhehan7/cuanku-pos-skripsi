// Log Q-372: baris pilihan "📅 teks ▼" (DropdownLine) yang turun 2 baris (huruf Sangat besar @320, Klasik + Modern):
// ▼ tepat setelah baris terpanjang (bukan di ujung kanan), 📅 dan ▼ di tengah tegak baris PERTAMA. Teks satu baris
// (huruf Normal @393): ▼ tetap tepat setelah teks dan di tengah barisnya. Pakai: node q372-check.mjs
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const ok = (name, cond, info = '') => {
  if (!cond) fails.push(name);
  console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond ? '' : ' ' + info));
};
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const [w, h, font] of [[320, 640, 'sangat-besar'], [393, 780, 'normal']]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w} huruf ${font}`;
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
    await page.evaluate((m, f) => {
      localStorage.setItem('setting.tampilan', m);
      localStorage.setItem('setting.ukuran-huruf', f);
    }, mode, font);
    // Rincian Laporan: baris "📅 Hari ini · <tanggal> ▼" (2 baris pada huruf Sangat besar @320)
    await page.goto(`${BASE}/l03?jenis=harian`, { waitUntil: 'networkidle0' });
    await sleep(1500);
    const m = await page.evaluate(() => {
      const line = [...document.querySelectorAll('[role=button]')].find((e) => (e.innerText || '').includes('Hari ini'));
      if (!line) return null;
      const text = [...line.querySelectorAll('div')].find((d) => d.innerText.startsWith('Hari ini') && !d.querySelector('div'));
      const range = document.createRange();
      range.selectNodeContents(text);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0);
      const lineHeight = parseFloat(getComputedStyle(text).lineHeight);
      const firstCenter = text.getBoundingClientRect().top + lineHeight / 2;
      // Gambar ikon = teks satu karakter berfont CuankuIcons (pusatnya dari kotak hurufnya)
      const icons = [...line.querySelectorAll('div')]
        .filter((d) => getComputedStyle(d).fontFamily.includes('CuankuIcons'))
        .map((d) => {
          const r = document.createRange();
          r.selectNodeContents(d);
          const b = r.getBoundingClientRect();
          return { left: b.left, center: b.top + b.height / 2 };
        });
      return { lines: new Set(rects.map((r) => Math.round(r.top))).size, right: Math.max(...rects.map((r) => r.right)), firstCenter, icons };
    });
    if (!m || m.icons.length !== 2) {
      ok(`${tag} baris periode ditemukan`, false, JSON.stringify(m));
    } else {
      const [lead, mark] = m.icons;
      const expectLines = font === 'sangat-besar' ? 2 : 1;
      ok(`${tag} teks ${expectLines} baris (kasus yang diuji)`, m.lines === expectLines, String(m.lines));
      ok(`${tag} ▼ tepat setelah baris terpanjang (≤ 8 px)`, mark.left - m.right >= 0 && mark.left - m.right <= 8, `teks s.d. ${Math.round(m.right)}, ▼ di ${Math.round(mark.left)}`);
      ok(`${tag} ▼ di tengah baris pertama (≤ 1,5 px)`, Math.abs(mark.center - m.firstCenter) <= 1.5, `selisih ${(mark.center - m.firstCenter).toFixed(1)}`);
      ok(`${tag} 📅 di tengah baris pertama (≤ 1,5 px)`, Math.abs(lead.center - m.firstCenter) <= 1.5, `selisih ${(lead.center - m.firstCenter).toFixed(1)}`);
    }
    if (font === 'sangat-besar') await page.screenshot({ path: `shots/q372-${mode}.png`, clip: { x: 0, y: 0, width: w, height: 220 } });
    await ctx.close();
  }
}
await browser.close();
console.log(fails.length ? `${fails.length} GAGAL` : 'Semua OK');

// Uji tata letak pratinjau Cuanku PoS di Chrome headless (render sungguhan, scroll & animasi berjalan).
// Pakai: node check.mjs <lebar> <tinggi> [shot-prefix] [ukuran-huruf: normal|besar|sangat-besar]
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const [w = '360', h = '640', shot = '', font = 'normal'] = process.argv.slice(2);
const width = Number(w);
const height = Number(h);
const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-first-run'],
});
const page = await browser.newPage();
await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(BASE, { waitUntil: 'networkidle0' });
await page.evaluate((f) => localStorage.setItem('setting.ukuran-huruf', f), font);

const clickLabel = (prefix, role = 'button') =>
  page.evaluate(
    (p, r) => {
      const el = [...document.querySelectorAll(`[role=${r}]`)].find((e) => (e.getAttribute('aria-label') || '').startsWith(p));
      if (!el) return false;
      el.click();
      return true;
    },
    prefix,
    role,
  );

/** Kolom aktif terlihat penuh di atas keypad? */
const fieldVisible = (label) =>
  page.evaluate((l) => {
    const f = [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith(l));
    const sel = [...document.querySelectorAll('[role=button]')].find((e) => e.getAttribute('aria-label') === 'Tutup keypad');
    let dock = sel;
    while (dock && getComputedStyle(dock).position !== 'absolute') dock = dock.parentElement;
    const fr = f.getBoundingClientRect();
    const kt = dock.getBoundingClientRect().top;
    const hint = [...document.querySelectorAll('[role=alert]')].find((e) => e.innerText.includes('kalau ingin mengisi dalam satuan'));
    const hr = hint?.getBoundingClientRect();
    // Batas atas area terlihat: bawah header (judul "… (K-0x)"), bukan tepi layar
    const header = [...document.querySelectorAll('[role=heading]')].find((e) => /\(K-0\d\)/.test(e.innerText));
    const headerBottom = header ? header.parentElement.getBoundingClientRect().bottom : 0;
    return {
      field: fr.top >= 0 && fr.bottom <= kt ? 'TERLIHAT' : `TERTUTUP (atas ${Math.round(fr.top)}, bawah ${Math.round(fr.bottom)}, keypad ${Math.round(kt)})`,
      tooltip: !hint
        ? 'tidak ada'
        : dock.contains(hint)
          ? 'DI KEYPAD'
          : hr.top >= headerBottom && hr.bottom <= kt
            ? 'TERLIHAT'
            : `TERTUTUP (atas ${Math.round(hr.top - headerBottom)})`,
    };
  }, label);

const out = [];
for (const mode of ['Klasik', 'Modern']) {
  // Tata letak umum semua halaman
  for (const path of ['/', '/k01', '/k02', '/k04', '/k05', '/u01', '/u02']) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await clickLabel(mode, 'radio');
    await sleep(300);
    await page.evaluate(checker);
    out.push(await page.evaluate((m, p) => window.__layoutCheck(`${m} ${p}`), mode, path));
    if (path === '/k02' || path === '/k04') {
      if (path === '/k04') {
        // Form K-04: buka Keypad Rupiah di Harga Jual, kolom harus terlihat di atas keypad
        await clickLabel('Harga Jual:');
        await sleep(1200);
        out.push(`${mode} K-04 Harga Jual + keypad: ${JSON.stringify(await fieldVisible('Harga Jual:'))}`);
        await clickLabel('Tutup keypad');
        await sleep(400);
      }
      await clickLabel('Dialog', 'radio');
      await sleep(500);
      out.push(await page.evaluate((m, p) => window.__layoutCheck(`${m} ${p} dialog`), mode, path));
    }
  }
  await page.goto(`${BASE}/k03`, { waitUntil: 'networkidle0' });
  await page.evaluate(() => {
    localStorage.removeItem('hint.satuan-berat-modern.seen');
    localStorage.setItem('setting.petunjuk', 'setiap');
  });
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(1500);
  await clickLabel(mode, 'radio');
  await sleep(300);
  await page.evaluate(checker);
  out.push(await page.evaluate((m) => window.__layoutCheck(`${m} K-03`), mode));
  await clickLabel('Stok Minimum:');
  await sleep(1200);
  out.push(`${mode} K-03 Stok Minimum + keypad: ${JSON.stringify(await fieldVisible('Stok Minimum:'))}`);
  if (shot) await page.screenshot({ path: `${shot}-${mode}-k03.png` });
  await clickLabel('Tutup keypad');

  await page.goto(`${BASE}/k02`, { waitUntil: 'networkidle0' });
  await sleep(1500);
  await clickLabel(mode, 'radio');
  await sleep(300);
  await clickLabel('Stok Saat Ini: 0 kg');
  await sleep(1200);
  out.push(`${mode} K-02 Stok Saat Ini + keypad: ${JSON.stringify(await fieldVisible('Stok Saat Ini:'))}`);
  if (shot) await page.screenshot({ path: `${shot}-${mode}-k02.png` });
}
console.log(`== ${width}x${height} huruf ${font} ==\n` + out.join('\n'));
await browser.close();

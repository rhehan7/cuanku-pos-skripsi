// Log Q-326: tile Rencana Belanja di Dashboard menyebut isi setiap tab ("n direncanakan", "n sedang dibeli",
// "n belum masuk stok"), 393 & 360 × 2 mode, data sendiri. Gambar tile disimpan untuk dicek mata (q326-<mode>-<lebar>.png).
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

for (const [w, h] of [
  [393, 780],
  [360, 800],
]) {
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    const page = await (await browser.createBrowserContext()).newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
    const press = (l, exact = false) =>
      page.evaluate(
        (l, exact) => {
          const all = [...document.querySelectorAll('[aria-label]')].filter((e) => {
            const a = (e.getAttribute('aria-label') || '').replace(/\u2060/g, '');
            return e.getClientRects().length && (exact ? a === l : a.startsWith(l));
          });
          all.at(-1)?.click();
          return all.length > 0;
        },
        l,
        exact,
      );
    const open = async (path) => {
      await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
      await sleep(1000);
    };
    // Label tile Rencana Belanja (nama + keterangan, dibacakan pembaca layar)
    const tile = () =>
      page.evaluate(() => [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') || '').find((a) => a.startsWith('Rencana Belanja')) ?? '');
    // Satu produk Stok Menipis yang belum diurus → Rencana Belanja
    const planOne = async () => {
      await open('/p01?tab=menipis');
      for (const box of await page.$$('[role=checkbox]')) {
        const can = await box.evaluate((e) => e.getClientRects().length > 0 && !/^Pilih semua|Sudah ada di Rencana Belanja|Sedang dibelanjakan|belum masuk stok/.test(e.getAttribute('aria-label') || ''));
        if (can) {
          await box.click();
          break;
        }
      }
      await press('Masukkan ke Rencana Belanja');
      await sleep(700);
    };
    const startShopping = async () => {
      await open('/r01?tab=rencana');
      await press('Mulai Belanja', true);
      await sleep(1200);
      await press('Mulai Belanja', true);
      await sleep(1500);
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);

    await open('/u01');
    // Kosong → tanpa keterangan, hanya nama menu (Log Q-397)
    ok(`${tag} kosong → tanpa keterangan`, !/direncanakan|sedang dibeli|belum masuk stok|Belum ada/.test(await tile()), await tile());
    // Produk 1: dibelanjakan lalu diselesaikan → belum masuk stok
    await planOne();
    await startShopping();
    await press('Selesaikan Belanja', true);
    await sleep(700);
    await press('Selesaikan', true);
    await sleep(1500);
    // Produk 2: sedang dibeli; produk 3: direncanakan
    await planOne();
    await startShopping();
    await planOne();
    await open('/u01');
    const label = await tile();
    ok(`${tag} tile menyebut ketiga tab, urut seperti tabnya`, /1 direncanakan\s+1 sedang dibeli\s+1 belum masuk stok/.test(label), label.replace(/\n/g, ' / '));
    const box = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Rencana Belanja'));
      el?.scrollIntoView({ block: 'center' });
      const r = el?.getBoundingClientRect();
      return r && { x: r.x, y: r.y, width: r.width, height: r.height, fits: el.scrollWidth <= el.clientWidth + 1 };
    });
    ok(`${tag} tile tidak melebar ke samping`, box?.fits, JSON.stringify(box));
    await sleep(300);
    const rect = await page.evaluate(() => {
      const r = [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Rencana Belanja'))?.getBoundingClientRect();
      return r && { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8), width: r.width + 16, height: r.height + 16 };
    });
    if (rect) await page.screenshot({ path: `q326-${mode}-${w}.png`, clip: rect });
    await page.close();
  }
}
console.log(out.join('\n'));
await browser.close();

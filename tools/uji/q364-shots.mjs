// Q-364: jarak bawah kartu produk di tab Rencana, Sedang Belanja, Riwayat (Rencana Belanja), 393×780, Klasik + Modern.
// Data sendiri: produk contoh → Stok Menipis → Rencana → Mulai Belanja (sebagian) → Selesaikan. Menyimpan screenshot
// q364-<mode>-<tab>.png di folder ini dan mencetak jarak dalam kartu: atas kartu → atas huruf kapital baris pertama, dan
// garis dasar / tepi bawah isi terakhir yang terlihat → tepi bawah kartu.
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const suffix = process.argv[2] || 'v1';
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const open = async (path) => {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' });
    await sleep(1000);
  };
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
  await open('/p01');
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await open('/p01');
  await press('Isi 13 produk contoh');
  await sleep(800);
  await open('/p01?tab=menipis');
  await press('Pilih semua');
  await sleep(300);
  await press('Masukkan ke Rencana Belanja');
  await sleep(800);

  // Kartu = elemen yang memuat nama produk tebal dan berlatar putih; diukur di elemen terdalam yang berlatar + bergaris/bayang
  const measure = (tab) =>
    page.evaluate((tab) => {
      const cards = [...document.querySelectorAll('#root div')].filter((d) => {
        const cs = getComputedStyle(d);
        const r = d.getBoundingClientRect();
        return d.getClientRects().length && r.top > 100 && r.bottom < innerHeight && r.width > 300 && (cs.boxShadow !== 'none' || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0) && cs.backgroundColor === 'rgb(255, 255, 255)' && /(Target|Tidak didapat)/.test(d.innerText) && d.innerText.split('\n').length < 9;
      });
      const rows = [];
      for (const card of cards) {
        if (cards.some((o) => o !== card && card.contains(o))) continue;
        const cr = card.getBoundingClientRect();
        // Tepi bawah isi terakhir: teks = garis dasar (≈ bawah kotak baris − (tinggi baris − ukuran huruf)/2 − descent), tombol = tepi latarnya
        let lastBottom = 0;
        let what = '';
        for (const el of card.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (!r.height || r.bottom > cr.bottom + 1) continue;
          const cs = getComputedStyle(el);
          const visibleBox = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(cs.borderBottomWidth) > 0 || cs.boxShadow !== 'none';
          let bottom = null;
          if (visibleBox && el !== card) bottom = r.bottom;
          else if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
            const fs = parseFloat(cs.fontSize);
            const lh = parseFloat(cs.lineHeight) || fs * 1.2;
            // Atkinson: descent 0.316 em dari kotak isi (ascent 0.984 + descent 0.316 = 1.3 em)
            bottom = r.bottom - (lh - 1.3 * fs) / 2 - 0.316 * fs;
          }
          if (bottom !== null && bottom > lastBottom) {
            lastBottom = bottom;
            what = (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30);
          }
        }
        rows.push(`${tab}: kartu ${Math.round(cr.height)} dp, bawah isi terakhir → tepi kartu ${(cr.bottom - lastBottom).toFixed(1)} dp [${what}] | jarak ke kartu berikut: ${(() => { const nx = cards.find((o) => o.getBoundingClientRect().top > cr.bottom - 1 && !card.contains(o)); return nx ? (nx.getBoundingClientRect().top - cr.bottom).toFixed(1) : '-'; })()}`);
      }
      return rows.slice(0, 3);
    }, tab);

  await open('/r01?tab=rencana');
  console.log(mode, (await measure('Rencana')).join('\n   '));
  await page.screenshot({ path: `tools/uji/q364-${mode}-rencana-${suffix}.png` });
  await press('Mulai Belanja', true);
  await sleep(1200);
  // Hanya dua produk pertama yang dibeli kali ini, sisanya tetap di Rencana (supaya ketiga tab berisi)
  const checks = await page.$$('[role=checkbox]');
  for (const c of checks.slice(2)) await c.click();
  await press('Mulai Belanja', true);
  await sleep(1500);
  await press('Tidak dapat', false);
  await sleep(600);
  console.log(mode, (await measure('Sedang')).join('\n   '));
  await page.screenshot({ path: `tools/uji/q364-${mode}-sedang-${suffix}.png` });
  await press('Jadi dapat');
  await sleep(500);
  await press('Selesaikan Belanja', true);
  await sleep(600);
  await press('Selesaikan', true);
  await sleep(1500);
  console.log(mode, (await measure('Riwayat')).join('\n   '));
  await page.screenshot({ path: `tools/uji/q364-${mode}-riwayat-${suffix}.png` });
  await ctx.close();
}
await browser.close();

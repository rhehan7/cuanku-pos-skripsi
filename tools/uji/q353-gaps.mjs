// Jarak TAMPAK kartu ringkasan Dashboard menurut garis huruf (Log Q-353): atas baris = garis atas huruf kapital, bawah baris =
// garis dasar (ekor huruf p/y diabaikan, mata membaca garis dasar). Tombol Klasik berbingkai: tepi bingkainya.
// Pakai: node q353-gaps.mjs
import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
for (const mode of ['klasik', 'modern']) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
  await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
  await sleep(1000);
  await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi 13 produk contoh')).at(-1)?.click());
  await sleep(800);
  for (const withSales of [false, true]) {
    if (withSales) {
      await page.goto(`${BASE}/t12`, { waitUntil: 'networkidle0' });
      await sleep(800);
      await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].filter((e) => (e.getAttribute('aria-label') || '').startsWith('Isi transaksi contoh')).at(-1)?.click());
      await sleep(1200);
      await page.evaluate(() => {
        const txs = JSON.parse(localStorage.getItem('db.transactions') || '[]');
        txs.find((t) => t.status === 'VALID').createdAt = new Date(Date.now() - 600000).toISOString();
        localStorage.setItem('db.transactions', JSON.stringify(txs));
      });
    }
    await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    const res = await page.evaluate((klasik) => {
      const norm = (s) => s.replace(/\u2060/g, '');
      const leaf = (txt) => [...document.querySelectorAll('*')].filter((e) => norm(e.textContent) === txt).at(-1);
      const leafStart = (txt) => [...document.querySelectorAll('*')].filter((e) => norm(e.textContent).startsWith(txt) && !(e.children.length && [...e.children].some((c) => norm(c.textContent).startsWith(txt)))).at(-1);
      const lines = (el) => {
        const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        const F = parseFloat(cs.fontSize); const L = parseFloat(cs.lineHeight);
        const hl = (L - 1.3 * F) / 2;
        return { capTop: r.top + hl + 0.316 * F, baseline: r.bottom - L + hl + 0.984 * F, left: r.left };
      };
      const title = leaf('Ringkasan hari ini');
      let card = title; while (card && (getComputedStyle(card).backgroundColor === 'rgba(0, 0, 0, 0)' || card.getBoundingClientRect().height < 100)) card = card.parentElement;
      const cs = getComputedStyle(card); const cr = card.getBoundingClientRect();
      const inner = { top: cr.top + parseFloat(cs.borderTopWidth), bottom: cr.bottom - parseFloat(cs.borderBottomWidth), left: cr.left + parseFloat(cs.borderLeftWidth) };
      const t = lines(title);
      const out = { atas: t.capTop - inner.top, kiri: t.left - inner.left };
      const btn = (prefix) => [...document.querySelectorAll('[role="button"]')].filter((e) => (e.getAttribute('aria-label') || '').includes(prefix)).at(-1);
      const linkBox = (labelText, prefix) => {
        if (klasik) { const r = btn(prefix).getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }
        const l = lines(leaf(labelText)); return { top: l.capTop, bottom: l.baseline };
      };
      // Lihat transaksi hari ini: di atasnya keterangan "Belum ada…" (baris terakhir) atau baris Jumlah transaksi
      const note = leafStart('Belum ada penjualan');
      const above1 = note ? lines(note).baseline : lines(leaf('Jumlah transaksi')).baseline;
      const tx = linkBox('Lihat transaksi', 'Lihat transaksi');
      // Garis pemisah = elemen setinggi 1 dp di bawah tautan
      const divider = [...card.querySelectorAll('div')].find((e) => e.getBoundingClientRect().height <= 1.5 && e.getBoundingClientRect().top > tx.bottom - 1 && e.getBoundingClientRect().width > 200);
      out.transaksi = { atas: tx.top - above1, bawah: divider ? divider.getBoundingClientRect().top - tx.bottom : null };
      const stock = leafStart('1 produk stok habis') || leafStart('5 produk stok menipis');
      if (stock) {
        const pr = linkBox('Lihat produknya', 'Lihat produknya');
        out.produk = { atas: pr.top - lines(stock).baseline, bawah: inner.bottom - pr.bottom };
      }
      out.bawahKartu = inner.bottom - (stock ? linkBox('Lihat produknya', 'Lihat produknya').bottom : tx.bottom);
      out.adaKeterangan = !!note;
      out.teks = document.body.innerText.includes('Belum ada penjualan');
      return out;
    }, mode === 'klasik');
    const r1 = (v) => (typeof v === 'boolean' ? v : typeof v === 'number' ? +v.toFixed(1) : v && Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x === null ? null : +x.toFixed(1)])));
    console.log(mode, withSales ? 'ADA penjualan' : 'kosong', JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, r1(v)]))));
  }
  await page.close();
}
await browser.close();

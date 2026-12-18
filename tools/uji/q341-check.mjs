// Log Q-341 / Q-348: ikon ⓘ di samping keterangan. Teks SATU baris → tengah lingkaran ikon = tengah baris. Teks BEBERAPA
// baris → ujung atas lingkaran ikon = garis atas huruf kapital baris pertama (font Atkinson: kotak font 0,984 + 0,316 em di
// tengah tinggi baris, kapital 0,668 em). Diukur di Sesuaikan Stok (Ringkasan: keterangan pembulatan; kolom Total Biaya: keterangan kolom) @393 & @360,
// 2 mode. Selisih ≤ 1 px. Lingkaran ikon MaterialCommunityIcons mulai 2/24 dari atas kotak ikonnya.
import puppeteer from 'puppeteer-core';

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
    await page.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
    const press = (l) => page.evaluate((l) => [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith(l))?.click(), l);
    await page.goto('http://localhost:8081/p01', { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto('http://localhost:8081/p01', { waitUntil: 'networkidle0' });
    await sleep(800);
    await press('Isi 13 produk contoh');
    await sleep(800);
    await press('Contoh Harga Modal dibulatkan');
    await sleep(800);
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => /kopi abc/i.test(p.name)).id);
    await page.goto(`http://localhost:8081/p09?id=${id}`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    // Baris keterangan: kotak ikon (lebar = ukuran ikon) + teks; tengah glyph ikon vs tengah baris pertama teks
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('div')]
        // Kotak ikon: selebar ikon (≤ 24 px), isinya teks penentu tinggi + glyph ikon
        .filter((d) => d.children.length === 2 && d.children[0].children.length === 2 && d.children[0].getBoundingClientRect().width <= 24 && /dibulatkan|Total yang dibayar|Batas pengingat/.test(d.children[1].innerText || ''))
        .map((d) => {
          const iconBox = d.children[0].children[1].getBoundingClientRect();
          const text = d.children[1].getBoundingClientRect();
          const lh = parseFloat(getComputedStyle(d.children[1]).lineHeight);
          const fontSize = parseFloat(getComputedStyle(d.children[1]).fontSize);
          const capTop = text.top + (lh - 1.3 * fontSize) / 2 + (0.984 - 0.668) * fontSize;
          const circleTop = iconBox.top + (iconBox.width * 2) / 24;
          const circleCenter = iconBox.top + iconBox.width / 2;
          const lines = Math.round(text.height / lh);
          const diff = lines > 1 ? circleTop - capTop : circleCenter - (text.top + lh / 2);
          return { text: d.children[1].innerText.slice(0, 24), lines, diff: +diff.toFixed(2) };
        }),
    );
    ok(`${tag} ditemukan keterangan pembulatan + keterangan kolom`, rows.length >= 1, JSON.stringify(rows));
    for (const r of rows) ok(`${tag} "${r.text}…" (${r.lines} baris): ${r.lines > 1 ? "ujung atas ikon = garis atas huruf baris pertama" : "ikon sejajar tengah baris"}`, r.diff !== null && Math.abs(r.diff) <= 1, `selisih ${r.diff} px`);
    await page.close();
  }
}
console.log(out.join('\n'));
await browser.close();

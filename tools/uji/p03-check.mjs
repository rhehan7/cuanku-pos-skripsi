// Uji P-03 tab Stok Menipis di 2 ukuran × 2 mode.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.setDefaultNavigationTimeout(180000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const layout = async (name) => {
  await page.evaluate(checker);
  out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
};
const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
const rows = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role=checkbox]')].map((e) => ({
      label: e.getAttribute('aria-label'),
      checked: e.getAttribute('aria-checked'),
      // Tidak bisa dicentang: nonaktif, ATAU bertanda tempatnya di alur belanja (baris itu tetap bisa ditekan untuk menjelaskan
      // alasannya, jadi di web tidak bertanda aria-disabled; Log Q-305)
      disabled: e.getAttribute('aria-disabled') === 'true' || /Sudah ada di Rencana Belanja|Sedang dibelanjakan|belum masuk stok/.test(e.getAttribute('aria-label') || ''),
    })),
  );
const click = (prefix, role = 'checkbox') =>
  page.evaluate(
    (p, r) => {
      const el = [...document.querySelectorAll(`[role=${r}]`)].find((e) => (e.getAttribute('aria-label') || '').startsWith(p));
      el?.click();
      return !!el;
    },
    prefix,
    role,
  );
const search = async (q) => {
  const h = await page.$('input[aria-label="Cari produk, nama atau barcode"]');
  await h.click({ clickCount: 3 });
  await page.keyboard.press('Backspace');
  if (q) await h.type(q);
  await sleep(500);
};
const pickExample = async (label) => {
  await page.evaluate(() => {
    const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight).pop();
    if (s) s.scrollTop = s.scrollHeight;
  });
  await sleep(500);
  await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Keadaan contoh'))?.click());
  await sleep(700);
  await page.evaluate((l) => [...document.querySelectorAll('[role=radio],[role=button]')].find((e) => (e.innerText || '').includes(l))?.click(), label);
  await sleep(800);
};
const button = () =>
  page.evaluate(() => {
    const b = [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Masukkan ke Rencana Belanja'));
    return b ? { label: b.getAttribute('aria-label'), disabled: b.getAttribute('aria-disabled') === 'true' } : null;
  });

for (const [w, h] of [[393, 780], [360, 800]]) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const mode of ['klasik', 'modern']) {
    const tag = `${mode} @${w}`;
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    // Sejak P-04 P-01 dibuka dengan "Data di HP ini": pilih contoh 13 produk dulu
    await pickExample('Contoh: 13 produk');
    await page.evaluate(() => {
      const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight);
      s.forEach((d) => (d.scrollTop = 0));
    });
    await sleep(400);
    let r = await rows();
    const names = r.filter((x) => !x.label.startsWith('Pilih semua')).map((x) => x.label.split('.')[0]);
    ok(`${tag} urutan: Habis di atas, lalu rasio terkecil`, names.join(',') === 'Indomie Goreng,Kopi Kapal Api Mix,Tepung Terigu,Gula Pasir,Sabun Cuci Piring 400 ml,Telur Ayam', names.join(', '));
    ok(`${tag} Telur Ayam "Sudah di Rencana" tidak bisa dicentang`, r.find((x) => x.label.startsWith('Telur Ayam'))?.disabled === true);
    // Ditekan → tetap tidak tercentang, alasannya dijelaskan (jangan pernah diam, Log Q-305)
    await click('Telur Ayam');
    await sleep(400);
    ok(`${tag} Telur Ayam ditekan → tidak tercentang + alasan`, (await rows()).find((x) => x.label.startsWith('Telur Ayam'))?.checked === 'false' && (await text()).includes('Ubah Target-nya lewat Ubah di tab Rencana.'));
    let b = await button();
    const below = (await text()).includes('Centang dulu produk yang mau dimasukkan ke Rencana Belanja.');
    const tx = await text();
    if (mode === 'klasik') ok(`${tag} Klasik: keterangan "Centang produk yang mau dimasukkan ke Rencana Belanja." saja`, tx.includes('Centang produk yang mau dimasukkan ke Rencana Belanja.') && !tx.includes('Produk yang stoknya hampir habis'));
    else ok(`${tag} Modern: keterangan "Centang produk yang mau dimasukkan ke Rencana Belanja." juga tampil`, tx.includes('Centang produk yang mau dimasukkan ke Rencana Belanja.') && !tx.includes('Produk yang stoknya hampir habis'));
    // Kedua mode: alasan hanya muncul saat tombol ditekan (Log Q-267 c; sebelumnya Klasik selalu tertulis di bawah tombol)
    ok(`${tag} tanpa tulisan alasan di bawah tombol`, !below);
    // Tombol nonaktif ditekan → pesan singkat berisi alasannya (jangan pernah diam)
    await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Masukkan ke Rencana Belanja'))?.click());
    await sleep(500);
    ok(`${tag} tombol nonaktif ditekan → pesan alasan`, await page.evaluate(() => [...document.querySelectorAll('[role=alert]')].some((e) => e.innerText.includes('Centang dulu produk yang mau dimasukkan ke Rencana Belanja.'))));
    await page.evaluate(() => [...document.querySelectorAll('[role=alert]')].forEach((e) => e.click()));
    await sleep(400);
    await layout(`${tag} awal`);
    // Q-34: tanda Habis hanya di produk stok 0 (Indomie Goreng); sejak Log Q-267 b ditulis di baris stok "Habis · Min …"
    const habis = await page.evaluate(() =>
      [...document.querySelectorAll('[role=checkbox]')]
        .filter((e) => [...e.querySelectorAll('div')].some((d) => d.children.length === 0 && d.innerText.trim().startsWith('Habis')))
        .map((e) => e.getAttribute('aria-label').split('.')[0]),
    );
    ok(`${tag} tanda Habis hanya di Indomie Goreng`, habis.join(',') === 'Indomie Goreng', habis.join(', '));
    // Baris Telur Ayam: label "Sudah ada di Rencana" utuh satu baris dan tidak menimpa nama
    out.push(`  ${tag} label: ` + (await page.evaluate(() => {
      const row = [...document.querySelectorAll('[role=checkbox]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Telur Ayam'));
      row?.scrollIntoView({ block: 'center' });
      const badge = [...row.querySelectorAll('div')].find((d) => d.children.length === 0 && d.innerText.trim() === 'Sudah ada di Rencana');
      if (!badge) return 'TIDAK ADA';
      const b = badge.getBoundingClientRect();
      const name = [...row.querySelectorAll('div')].find((d) => d.children.length === 0 && d.innerText.trim() === 'Telur Ayam').getBoundingClientRect();
      const oneLine = b.height < 30;
      return `${oneLine ? 'satu baris' : 'TERPOTONG/DUA BARIS'}, ${b.top >= name.bottom ? 'di bawah nama' : 'TIDAK di bawah nama'}`;
    })));
    if (w === 360) await page.screenshot({ path: `shots/p03-${mode}-360-label.png` });
    if (w === 393) await page.screenshot({ path: `shots/p03-${mode}-393-awal.png` });

    await click('Gula Pasir');
    await sleep(300);
    r = await rows();
    ok(`${tag} centang Gula → Pilih Semua "sebagian"`, r.find((x) => x.label.startsWith('Pilih semua'))?.checked === 'mixed');
    await click('Pilih semua');
    await sleep(300);
    b = await button();
    ok(`${tag} Pilih Semua → 5 dicentang (Telur tidak)`, b?.label === 'Masukkan ke Rencana Belanja (5)' && !b.disabled, b?.label);
    await layout(`${tag} dicentang`);
    if (w === 393) await page.screenshot({ path: `shots/p03-${mode}-393-dicentang.png` });
    await click('Pilih semua');
    await sleep(300);
    ok(`${tag} Pilih Semua lagi → semua lepas`, (await button())?.label === 'Masukkan ke Rencana Belanja (0)');

    // Pencarian menyaring tab dan Pilih Semua mengikuti
    await search('kopi');
    r = await rows();
    ok(`${tag} cari "kopi" → 1 produk, Pilih Semua (1)`, r.length === 2 && r[0].label === 'Pilih semua 1 produk yang tampil', r.map((x) => x.label).join(' | '));
    await click('Pilih semua');
    await sleep(300);
    await search('');
    ok(`${tag} setelah cari: hanya Kopi Kapal Api yang dicentang`, (await button())?.label === 'Masukkan ke Rencana Belanja (1)');

    // Masukkan ke Rencana
    await page.evaluate(() => [...document.querySelectorAll('[role=button]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Masukkan ke Rencana Belanja'))?.click());
    await sleep(500);
    const t1 = await text();
    r = await rows();
    ok(`${tag} masukkan → toast, Kopi jadi "Sudah di Rencana", centang kosong`, t1.includes('1 produk contoh ditandai sudah di Rencana Belanja') && r.find((x) => x.label.startsWith('Kopi Kapal Api'))?.disabled && (await button())?.label === 'Masukkan ke Rencana Belanja (0)');

    // Tanpa hasil di tab ini
    await search('air mineral');
    ok(`${tag} cari produk yang stoknya aman → tidak ditemukan di tab ini`, (await text()).includes('Tidak ada produk stok menipis dengan nama, kategori, atau barcode “air mineral”'));
    await search('');

    // Semua stok aman
    await pickExample('Semua stok aman');
    const t2 = await text();
    ok(`${tag} semua stok aman → pesan, tanpa tombol bawah`, t2.includes('Semua stok aman') && (await page.evaluate((s) => [...document.querySelectorAll('[aria-label]')].some((e) => (e.getAttribute('aria-label') || '').startsWith(s)), "Stok Menipis, 0 produk")) && !(await button()));
    await layout(`${tag} aman`);

    // Rencana Belanja dimatikan
    await pickExample('Rencana Belanja dimatikan');
    r = await rows();
    const t3 = await text();
    ok(`${tag} Rencana mati → tanpa centang, tanpa tombol, label Sudah di Rencana hilang`, r.length === 0 && !(await button()) && !t3.includes('Sudah ada di Rencana') && t3.includes('Indomie Goreng'));
    ok(`${tag} Rencana mati → badge Habis tetap ada`, t3.includes('Habis'));
    await layout(`${tag} rencana mati`);
    if (w === 393) await page.screenshot({ path: `shots/p03-${mode}-393-rencana-mati.png` });

    // Belum ada produk
    await pickExample('Belum ada produk');
    ok(`${tag} belum ada produk → pesan + [Buka Semua Produk]`, (await text()).includes('Belum ada produk') && (await click('Buka Semua Produk', 'button')));
  }
}

// Tombol Dashboard "n produk stok menipis" → tab Stok Menipis diuji di lowstock-link.mjs (memakai produk di HP,
// sedangkan uji ini memakai data contoh P-01)
console.log(out.join('\n'));
await browser.close();

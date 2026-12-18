// Uji alur P-07 Hapus Produk (arsip) dari P-01/P-02, 2 ukuran × 2 mode.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);

for (const [w, h] of [[393, 780], [360, 800]]) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(180000);
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const text = () => page.evaluate(() => document.body.innerText.replace(/\u2060/g, ''));
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };
    const press = (label, role = 'button', exact = false) =>
      page.evaluate(
        (l, r, x) => {
          const el = [...document.querySelectorAll(`[role=${r}]`)].filter((e) => e.offsetParent !== null).find((e) => (x ? e.getAttribute('aria-label') === l : (e.getAttribute('aria-label') || '').startsWith(l)));
          el?.click();
          return !!el;
        },
        label,
        role,
        exact,
      );
    const scrollBottom = () =>
      page.evaluate(() => {
        const s = [...document.querySelectorAll('div')].filter((d) => getComputedStyle(d).overflowY === 'auto' && d.scrollHeight > d.clientHeight).pop();
        if (s) s.scrollTop = s.scrollHeight;
      });
    const openDelete = async (name) => {
      await press(`${name}, `);
      await sleep(700);
      await press('Hapus Produk', 'button', true);
      await sleep(800);
    };
    const keys = async (seq) => {
      for (const k of seq) {
        await press(k, 'button', true);
        await sleep(80);
      }
      await press('Tutup keypad', 'button', true);
      await sleep(400);
    };
    const typeInto = async (label, value) => {
      const hnd = await page.evaluateHandle((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l && e.offsetParent !== null), label);
      await hnd.click({ clickCount: 3 });
      await page.keyboard.press('Backspace');
      await hnd.type(value);
      await sleep(200);
    };

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
    await sleep(1200);
    await scrollBottom();
    await sleep(300);
    await press('Isi 13 produk contoh');
    await sleep(900);

    // 1. Stok 0 → dialog Hapus Produk? → [Batal] tidak menghapus
    await openDelete('Indomie Goreng');
    let t = await text();
    ok(`${tag} stok 0 → dialog "Hapus Produk?"`, t.includes('Hapus Produk?') && t.includes('“Indomie Goreng” akan dihapus dari daftar produk. Riwayat transaksi dan laporan tetap tersimpan.'));
    await layout(`${tag} dialog Hapus Produk?`);
    if (w === 393) await page.screenshot({ path: `shots/p07-${mode}-393-hapus.png` });
    await press('Batal', 'button', true);
    await sleep(600);
    ok(`${tag} [Batal] → produk tetap ada`, !(await text()).includes('Hapus Produk?') && (await text()).includes('Indomie Goreng'));

    // 2. [Hapus] → arsip, hilang dari daftar, pesan
    await openDelete('Indomie Goreng');
    await press('Hapus', 'button', true);
    await sleep(900);
    t = await text();
    ok(`${tag} [Hapus] → pesan + hilang dari daftar`, t.includes('Produk Indomie Goreng dihapus.') && t.includes('12 produk, urut nama') && !t.includes('Indomie Goreng,'));
    const archived = await page.evaluate(() => JSON.parse(localStorage.getItem('db.products') || '[]').find((p) => p.name === 'Indomie Goreng'));
    ok(`${tag} data tetap ada, ditandai arsip (bukan dihapus)`, !!archived?.archivedAt && archived.updatedAt === archived.archivedAt);

    // 3. Stok masih ada → Produk Belum Bisa Dihapus
    await openDelete('Kopi ABC Susu');
    t = await text();
    ok(`${tag} stok 25 → "Produk Belum Bisa Dihapus" + alasan`, t.includes('Produk Belum Bisa Dihapus') && t.includes('Stok masih 25 pcs. Kosongkan lewat Sesuaikan Stok terlebih dahulu.'));
    await layout(`${tag} dialog Belum Bisa Dihapus`);
    if (w === 393) await page.screenshot({ path: `shots/p07-${mode}-393-belum.png` });
    await press('Buka Sesuaikan Stok', 'button', true);
    await sleep(700);
    t = await text();
    // Sejak P-09 (03/11/2026): tombol pintas membuka Sesuaikan Stok untuk produk itu, Kembali → daftar lagi
    ok(`${tag} [Buka Sesuaikan Stok] → halaman Sesuaikan Stok produk itu`, !t.includes('Produk Belum Bisa Dihapus') && page.url().includes('/p09') && t.includes('Kopi ABC Susu') && t.includes('Stok saat ini 25 pcs'));
    await press('Kembali', 'button', true);
    await sleep(900);
    await openDelete('Kopi ABC Susu');
    await press('OK', 'button', true);
    await sleep(600);
    ok(`${tag} [OK] menutup, produk tetap ada`, !(await text()).includes('Produk Belum Bisa Dihapus') && (await text()).includes('Kopi ABC Susu'));

    // 4. Setelah muat ulang: tetap terhapus
    await page.reload({ waitUntil: 'networkidle0' });
    await sleep(1200);
    t = await text();
    ok(`${tag} muat ulang → tetap 12 produk`, t.includes('12 produk, urut nama') && !t.includes('Indomie Goreng,'));

    // 5. Nama produk yang dihapus boleh dipakai lagi; produk baru stok 0 → Stok Menipis → Rencana → alasan Rencana
    await press('Tambah Produk');
    await sleep(1500);
    await typeInto('Nama Produk', 'Indomie Goreng');
    await press('Kategori');
    await sleep(700);
    await press('Sembako', 'radio');
    await sleep(600);
    await press('Stok Minimum');
    await sleep(500);
    await keys(['5']);
    await press('Harga Jual');
    await sleep(500);
    await keys(['3', '5', '0', '0']);
    await press('Simpan Produk');
    await sleep(1800);
    t = await text();
    ok(`${tag} nama produk yang dihapus dipakai lagi → tersimpan`, t.includes('Produk Indomie Goreng disimpan.') && t.includes('13 produk, urut nama'));
    await press('Stok Menipis', 'radio');
    await sleep(600);
    await press('Indomie Goreng.', 'checkbox');
    await sleep(300);
    await press('Masukkan ke Rencana Belanja');
    await sleep(700);
    await press('Semua Produk', 'radio');
    await sleep(600);
    await openDelete('Indomie Goreng');
    t = await text();
    ok(`${tag} ada di Rencana Belanja → alasan Rencana`, t.includes('Produk Belum Bisa Dihapus') && t.includes('Produk masih ada di Rencana Belanja. Keluarkan dulu dari Rencana Belanja.') && !t.includes('Stok masih'));
    await press('OK', 'button', true);
    await sleep(600);

    // 6. Contoh 13 produk: Telur Ayam (stok + Rencana) → 2 alasan; hapus contoh stok 0 → hilang dari layar
    await scrollBottom();
    await sleep(300);
    await press('Keadaan contoh');
    await sleep(700);
    await press('Contoh: 13 produk', 'radio');
    await sleep(800);
    await openDelete('Telur Ayam');
    t = await text();
    ok(`${tag} contoh Telur Ayam → stok + Rencana (2 alasan)`, t.includes('Stok masih 4 kg 200 gram.') && t.includes('Produk masih ada di Rencana Belanja.'));
    await layout(`${tag} dialog 2 alasan`);
    const btns = await page.evaluate(() => [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label')).filter((l) => l && l.startsWith('Buka ')));
    ok(`${tag} tiap alasan punya tombol pintas`, btns.includes('Buka Sesuaikan Stok') && btns.includes('Buka Rencana Belanja'), btns.join(', '));
    if (w === 393) await page.screenshot({ path: `shots/p07-${mode}-393-dua.png` });
    await press('Buka Rencana Belanja', 'button', true);
    await sleep(700);
    t = await text();
    ok(`${tag} [Buka Rencana Belanja] → dialog tertutup + penjelasan`, !t.includes('Produk Belum Bisa Dihapus') && t.includes('produk contoh tidak ada di Rencana Belanja sungguhan'));
    await openDelete('Indomie Goreng');
    await press('Hapus', 'button', true);
    await sleep(900);
    t = await text();
    ok(`${tag} contoh: hapus Indomie → 12 produk di layar`, t.includes('Produk Indomie Goreng dihapus.') && t.includes('12 produk, urut nama'));

    // 7. Keadaan contoh "Alur belanja": tiap alasan + tombolnya, tombol selebar [OK]
    await scrollBottom();
    await sleep(300);
    await press('Keadaan contoh');
    await sleep(700);
    await press('Alur belanja', 'radio');
    await sleep(800);
    const shortcuts = () =>
      page.evaluate(() => {
        const vis = [...document.querySelectorAll('[role=button]')].filter((e) => e.offsetParent !== null);
        const okBtn = vis.find((e) => e.getAttribute('aria-label') === 'OK');
        const w0 = okBtn ? Math.round(okBtn.getBoundingClientRect().width) : -1;
        const b = vis.filter((e) => (e.getAttribute('aria-label') || '').startsWith('Buka '));
        return { labels: b.map((e) => e.getAttribute('aria-label')), sameWidth: b.every((e) => Math.abs(Math.round(e.getBoundingClientRect().width) - w0) <= 1) };
      });
    for (const [name, want, shot] of [
      ['Sabun Cuci Piring 400 ml', ['Buka Sedang Belanja'], 'sedang'],
      ['Kopi Kapal Api Mix', ['Buka Riwayat Belanja'], 'riwayat'],
      ['Minyak Goreng 1 Liter', ['Buka Sedang Belanja', 'Buka Riwayat Belanja'], 'keduanya'],
      ['Beras Pandan Wangi', ['Buka Sesuaikan Stok', 'Buka Rencana Belanja', 'Buka Sedang Belanja', 'Buka Riwayat Belanja'], 'semua'],
    ]) {
      await openDelete(name);
      const s = await shortcuts();
      ok(`${tag} alur belanja: ${name} → ${want.join(' + ')}`, s.labels.join('|') === want.join('|'), s.labels.join(', '));
      ok(`${tag} alur belanja: ${name} tombol selebar [OK]`, s.sameWidth);
      await layout(`${tag} dialog ${shot}`);
      if (w === 393) await page.screenshot({ path: `shots/p07b-${mode}-393-${shot}.png` });
      await press(want[want.length - 1], 'button', true);
      await sleep(700);
      t = await text();
      ok(`${tag} alur belanja: [${want[want.length - 1]}] → dialog tertutup + penjelasan`, !t.includes('Produk Belum Bisa Dihapus') && t.includes('Contoh saja:'));
    }
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();

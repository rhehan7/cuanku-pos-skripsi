// Simulasi Log Q-305 (pemilik 19/11/2026): tab Stok Menipis tetap sinkron dengan alur belanja. Di setiap tahap (Rencana →
// Sedang Belanja → [Tidak dapat] → Selesaikan → Riwayat → Masukkan ke stok) tanda tiap produk di Stok Menipis dibandingkan
// dengan data belanja yang tersimpan (satu sumber kebenaran): "Sudah ada di Rencana" / "Sedang dibelanjakan" / "Sudah
// dibeli, belum masuk stok"; yang bertanda tidak bisa dicentang dan menjelaskan alasannya; produk hilang dari tab hanya
// bila stoknya sudah di atas minimum. Data sendiri: 13 produk contoh. 393 × 2 mode (`semua` = juga 360).
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const sizes = process.argv[2] === 'semua' ? [[393, 780], [360, 800]] : [[393, 780]];

// Tanda yang seharusnya, dihitung dari data tersimpan (aturan yang sama dengan belanja-stok: Rencana → Sedang → belum masuk stok)
const REASON = {
  rencana: 'Sudah ada di Rencana Belanja.',
  sedang: 'Sedang dibelanjakan.',
  riwayat: 'Sudah dibeli, tetapi belum masuk stok.',
};

for (const [w, h] of sizes) {
  for (const mode of ['klasik', 'modern']) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const tag = `${mode} @${w}`;
    const norm = (s) => s.replace(/\u2060/g, '').replace(/\u00A0/g, ' ');
    const text = () => page.evaluate(() => document.body.innerText).then(norm);
    const has = async (s) => (await text()).includes(s);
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
    const store = (k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]'), k);

    /** Tempat setiap produk di alur belanja menurut data tersimpan. */
    const expectedPlaces = async () => {
      const plan = (await store('db.shoppingPlan')).filter((r) => !r.archivedAt);
      const sessions = new Map((await store('db.shoppingSessions')).map((s) => [s.id, s.status]));
      const items = await store('db.shoppingItems');
      const stocked = new Set((await store('db.stockAdjustments')).filter((a) => a.shoppingItemId && a.status !== 'DIBATALKAN').map((a) => a.shoppingItemId));
      const places = new Map();
      const add = (id, p) => places.set(id, [...(places.get(id) || []), p]);
      for (const r of plan) add(r.productId, 'rencana');
      for (const i of items) {
        if (sessions.get(i.sessionId) === 'SEDANG') add(i.productId, 'sedang');
        if (sessions.get(i.sessionId) === 'SELESAI' && !i.notObtained && !stocked.has(i.id)) add(i.productId, 'riwayat');
      }
      return places;
    };

    /** Baris tab Stok Menipis (nama → label lengkap), digulir sampai semua baris tergambar. */
    const menipisRows = async () => {
      await open('/p01?tab=menipis');
      const rows = new Map();
      for (let i = 0; i < 8; i++) {
        const batch = await page.evaluate(() =>
          [...document.querySelectorAll('[role=checkbox]')]
            .map((e) => (e.getAttribute('aria-label') || '').replace(/\u2060/g, '').replace(/\u00A0/g, ' '))
            .filter((a) => / Stok /.test(a) || /\. Habis\./.test(a)),
        );
        for (const label of batch) rows.set(label.split('. ')[0], label);
        await page.evaluate(() => {
          const sc = [...document.querySelectorAll('div')].filter((d) => d.scrollHeight > d.clientHeight + 4 && getComputedStyle(d).overflowY !== 'visible');
          for (const s of sc) s.scrollTop += 600;
        });
        await sleep(250);
      }
      return rows;
    };

    /** Bandingkan tab Stok Menipis dengan data: produk yang tampil = stok ≤ minimum; tanda/alasan = tempatnya di alur belanja. */
    const checkSync = async (stage) => {
      const products = (await store('db.products')).filter((p) => !p.archivedAt);
      const low = products.filter((p) => p.stock <= p.minStock);
      const places = await expectedPlaces();
      const lowNames = new Set(low.map((p) => p.name));
      // Kartu ringkasan Dashboard: hanya produk yang belum diurus di Rencana Belanja (Log Q-308); tile Kelola Produk: semua
      const todo = low.filter((p) => !(places.get(p.id) || []).length);
      const wantOut = todo.filter((p) => p.stock <= 0).length;
      const wantLow = todo.length - wantOut;
      await open('/u01');
      const dash = await text();
      const gotLow = Number(dash.match(/(\d+) produk stok menipis/)?.[1] || 0);
      const gotOut = Number(dash.match(/(\d+) produk stok habis/)?.[1] || 0);
      const allOut = low.filter((p) => p.stock <= 0).length;
      const tileOk = (low.length - allOut === 0 || dash.includes(`${low.length - allOut} stok menipis`)) && (allOut === 0 || dash.includes(`${allOut} stok habis`));
      ok(`${tag} ${stage}: ringkasan Dashboard menipis ${wantLow} / habis ${wantOut}, tile semua`, gotLow === wantLow && gotOut === wantOut && tileOk, `ringkasan ${gotLow}/${gotOut}`);
      // Stok Menipis dibuka terakhir: langkah uji berikutnya berlanjut dari tab itu
      const rows = await menipisRows();
      const problems2 = [];
      for (const name of rows.keys()) if (!lowNames.has(name)) problems2.push(`${name} tampil padahal stok aman`);
      for (const p of low) {
        const label = rows.get(p.name);
        if (!label) { problems2.push(`${p.name} (stok ${p.stock}) tidak tampil`); continue; }
        const pl = places.get(p.id) || [];
        const want = pl.includes('rencana') ? REASON.rencana : pl.includes('sedang') ? REASON.sedang : pl.includes('riwayat') ? REASON.riwayat : null;
        const gotReason = Object.values(REASON).find((r) => label.includes(r)) || null;
        if (want !== gotReason) problems2.push(`${p.name}: seharusnya "${want || 'tanpa tanda'}", tampil "${gotReason || 'tanpa tanda'}"`);
      }
      ok(`${tag} ${stage}: Stok Menipis sinkron dengan data belanja (${low.length} produk)`, problems2.length === 0, problems2.join(' | '));
      return { low, places };
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);
    const products = await store('db.products');
    const byName = (n) => products.find((p) => p.name === n);

    // 0. Awal: belum ada belanja → semua produk menipis tanpa tanda dan bisa dicentang
    await checkSync('awal');

    // 1. Stok Menipis → Rencana (semua)
    await open('/p01?tab=menipis');
    await press('Pilih semua');
    await sleep(300);
    await press('Masukkan ke Rencana Belanja');
    await sleep(900);
    const st1 = await checkSync('setelah masuk Rencana');
    ok(`${tag} semua produk menipis berlabel Rencana`, st1.low.every((p) => (st1.places.get(p.id) || []).includes('rencana')));
    // Tidak ada lagi yang bisa dicentang → [Pilih semua] / tombol Masukkan tidak menawarkan apa pun
    // Tidak ada yang bisa dicentang: baris [Pilih semua] disembunyikan, tombol Masukkan (0)
    ok(`${tag} tidak ada produk yang bisa dicentang lagi`, await page.evaluate(() => !document.querySelector('[aria-label^="Pilih semua"]') && !![...document.querySelectorAll('[aria-label]')].find((e) => e.getAttribute('aria-label') === 'Masukkan ke Rencana Belanja (0)')));
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${tag} Stok Menipis (Rencana)`));

    // 2. Mulai Belanja semua → Sedang Belanja
    await open('/r01');
    await press('Mulai Belanja', true);
    await sleep(1200);
    await press('Mulai Belanja', true);
    await sleep(1500);
    await checkSync('setelah Mulai Belanja');
    ok(`${tag} Stok Menipis: label "Sedang dibelanjakan"`, await has('Sedang dibelanjakan'));
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${tag} Stok Menipis (Sedang Belanja)`));
    // Ditekan → alasan menunjuk tab Sedang Belanja (jangan pernah diam)
    const kopi = byName('Kopi Kapal Api Mix');
    await press('Kopi Kapal Api Mix.');
    await sleep(500);
    ok(`${tag} produk sedang dibelanjakan ditekan → dijelaskan`, await has('Lihat di Rencana Belanja, tab Sedang Belanja.'));
    // Pintu B (Tambah di Rencana) MENGIZINKAN produk yang sedang dibelanjakan setelah ditanya (Log Q-312 B). Tab Rencana dibuka
    // langsung: ada belanja berjalan → Rencana Belanja membuka tab Sedang Belanja
    await open('/r01?tab=rencana');
    await press('Tambah', true);
    await sleep(1200);
    await press('Produk');
    await sleep(700);
    await press('Kopi Kapal Api Mix');
    await sleep(500);
    ok(`${tag} Tambah Rencana: produk sedang dibelanjakan bisa dipilih (bertanda)`, await has('Stok Saat Ini'));
    await press('Simpan', true);
    await sleep(700);
    ok(`${tag} Simpan → ditanya dulu "sedang dibelanjakan di …"`, (await has('Kopi Kapal Api Mix sedang dibelanjakan di')) && (await has('Tetap tambahkan')));
    await press('Batal', true);
    await sleep(500);
    ok(`${tag} [Batal] → tidak ditambahkan`, !(await store('db.shoppingPlan')).some((r) => !r.archivedAt && r.productId === kopi.id));
    await page.goto(`${BASE}/u01`, { waitUntil: 'networkidle0' });
    await sleep(600);

    // 3. [Tidak dapat] Telur Ayam → masih Sedang dibelanjakan sampai Selesaikan
    await open('/r01?tab=sedang');
    await press('Tidak dapat Telur Ayam');
    await sleep(600);
    await checkSync('setelah [Tidak dapat] Telur');

    // 4. Selesaikan → Telur kembali ke Rencana, yang didapat "belum masuk stok"
    await open('/r01?tab=sedang');
    await press('Selesaikan Belanja', true);
    await sleep(600);
    await press('Selesaikan', true);
    await sleep(1500);
    const st4 = await checkSync('setelah Selesaikan Belanja');
    const telur = byName('Telur Ayam');
    ok(`${tag} Telur (tidak dapat) kembali berlabel Rencana`, (st4.places.get(telur.id) || []).includes('rencana'));
    ok(`${tag} produk yang didapat berlabel "Sudah dibeli, belum masuk stok"`, (await has('Sudah dibeli, belum masuk stok')) && (st4.places.get(kopi.id) || []).includes('riwayat'));
    await press('Kopi Kapal Api Mix.');
    await sleep(500);
    ok(`${tag} produk belum masuk stok ditekan → menunjuk tab Riwayat`, await has('Masukkan ke stok lewat Rencana Belanja, tab Riwayat.'));
    await page.evaluate(checker);
    out.push(await page.evaluate((n) => window.__layoutCheck(n), `${tag} Stok Menipis (Riwayat)`));

    // 5. Masukkan semua ke stok → produk yang stoknya kini di atas minimum hilang dari tab; Indomie (tanpa Total Biaya) tetap
    await open('/r01?tab=riwayat');
    await press('Masukkan semua ke stok');
    await sleep(1500);
    const n = (await text()).match(/Masukkan (\d+) produk ke stok/)?.[1];
    await press(`Masukkan ${n} produk ke stok`, true);
    await sleep(600);
    await press('Masukkan', true);
    await sleep(1500);
    const st5 = await checkSync('setelah Masukkan semua ke stok');
    const after = (await store('db.products')).find((p) => p.id === kopi.id);
    ok(`${tag} Kopi masuk stok dan hilang dari Stok Menipis (stok ${after.stock} > min ${after.minStock})`, after.stock > after.minStock && !st5.low.some((p) => p.id === kopi.id));
    const indomie = byName('Indomie Goreng');
    ok(`${tag} Indomie (Total Biaya kosong) tetap "belum masuk stok"`, (st5.places.get(indomie.id) || []).includes('riwayat'));

    // 6. Rencana lagi untuk produk bebas (bila ada): centang → masuk Rencana, label ikut berganti
    const free = st5.low.filter((p) => !(st5.places.get(p.id) || []).length);
    if (free.length) {
      await open('/p01?tab=menipis');
      await press(`${free[0].name}.`);
      await sleep(300);
      await press('Masukkan ke Rencana Belanja');
      await sleep(900);
      await checkSync(`${free[0].name} dimasukkan lagi ke Rencana`);
    }
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();

// Uji alur Loyalitas Y-01–Y-04 (Fitur 5, Log Q-210–Q-212; Q-242: menu Loyalitas langsung Data Pelanggan + pilihan periode), 2 ukuran × 2 mode (`one` = 393 saja). Data sendiri: produk +
// transaksi contoh (bernama dan tanpa nama). Alur: belum ada periode → Buat Periode pertama (Tanggal Mulai dipilih,
// [Satu tahun]) → Aktif + Data Pelanggan (urutan, tautan Pembeli tanpa nama di atas daftar) → Detail Pelanggan → periode kedua
// (Tanggal Mulai terkunci) → periode lampau Selesai mengunci transaksinya (Edit/Batalkan tidak ada) → Arsip.
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const BASE = 'http://localhost:8081';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
const ok = (name, cond, extra = '') => out.push(`${cond ? 'OK   ' : 'GAGAL'} ${name}${extra ? ` (${extra})` : ''}`);
const one = process.argv[2] === 'one';
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const longDate = (d) => `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

for (const [w, h] of one ? [[393, 780]] : [[393, 780], [360, 800]]) {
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
    const layout = async (name) => {
      await page.evaluate(checker);
      out.push(await page.evaluate((n) => window.__layoutCheck(n), name));
    };

    await open('/p01');
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);
    await open('/p01');
    await press('Isi 13 produk contoh');
    await sleep(800);
    await open('/t12');
    await press('Isi transaksi contoh', true);
    await sleep(1500);

    // 1. Belum ada periode → Buat Periode pertama: Tanggal Mulai = tanggal 1 bulan ini, Selesai lewat [Satu tahun]
    await open('/y01');
    ok(`${tag} Y-01 tanpa periode: dijelaskan + [Buat Periode Baru]`, (await has('Belum ada periode loyalitas.')) && (await has('Buat Periode Baru')));
    await layout(`${tag} Y-01 kosong`);
    await press('Buat Periode Baru');
    await sleep(1200);
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    await press('Pilih Tanggal Mulai');
    await sleep(800);
    await press(longDate(first));
    await sleep(300);
    await press('Terapkan', true);
    await sleep(600);
    await press('Satu tahun');
    await sleep(400);
    const endA = new Date(first.getFullYear() + 1, first.getMonth(), 0);
    const nameA = `Periode Loyalitas ${first.getFullYear()}/${endA.getFullYear()}`;
    ok(`${tag} Y-02: [Satu tahun] → Selesai ${longDate(endA)}, nama otomatis`, (await has(longDate(endA))) && (await page.evaluate((n) => [...document.querySelectorAll('input')].some((i) => i.value === n), nameA)));
    await layout(`${tag} Y-02`);
    await press('Simpan', true);
    await sleep(1200);
    const periods = await page.evaluate(() => JSON.parse(localStorage.getItem('db.loyaltyPeriods') || '[]'));
    ok(`${tag} periode tersimpan (tanggal-hari) → Loyalitas langsung Data Pelanggan periode Aktif`, periods.length === 1 && periods[0].start === key(first) && periods[0].end === key(endA) && (await has(' · Aktif')) && (await has('Periode')), JSON.stringify(periods[0]));

    // 2. Data Pelanggan: metrik dari transaksi contoh; urut; Pembeli Tanpa Nama = tautan di atas daftar, bukan kartu (Log Q-327)
    await sleep(1500);
    let t = await text();
    ok(`${tag} Y-03: pelanggan + Total Pembelian/Transaksi/Keuntungan`, t.includes('Siti Aminah') && t.includes('Total Pembelian') && t.includes('Keuntungan'));
    // Tautan "Pembeli tanpa nama ›" tepat di atas kartu pertama (bukan kartu di daftar)
    const anonLink = await page.evaluate(() => {
      const link = [...document.querySelectorAll('[aria-label]')].find((e) => (e.getAttribute('aria-label') || '').startsWith('Lihat pembeli tanpa nama, '));
      const firstCard = [...document.querySelectorAll('[role=button]')].find((e) => /, Total Pembelian /.test(e.getAttribute('aria-label') || ''));
      const isCard = [...document.querySelectorAll('[role=button]')].some((e) => /^Pembeli Tanpa Nama, Total Pembelian/.test(e.getAttribute('aria-label') || ''));
      return { link: !!link, above: !!link && !!firstCard && link.getBoundingClientRect().bottom <= firstCard.getBoundingClientRect().top + 1, isCard };
    });
    ok(`${tag} Y-03: tautan Pembeli tanpa nama di atas kartu pertama, bukan kartu`, anonLink.link && anonLink.above && !anonLink.isCard, JSON.stringify(anonLink));
    await layout(`${tag} Y-03`);
    // Log Q-374: urut Keuntungan terbesar = keuntungan diterima dulu, lalu keuntungan yang menunggu lunas (semua hutang
    // hari ini), lalu nama; Pembeli Tanpa Nama tetap paling bawah. Urutan bawaan (Log Q-280)
    ok(`${tag} Y-03: urutan bawaan Keuntungan terbesar`, (await has('Keuntungan terbesar')) || (await page.evaluate(() => !!document.querySelector('[aria-label="Urutkan, sekarang Keuntungan terbesar"]'))));
    const byProfit = await page.evaluate(() =>
      [...document.querySelectorAll('[role=button]')]
        .map((e) => e.getAttribute('aria-label') || '')
        .filter((a) => /, Total Pembelian /.test(a))
        .map((a) => {
          const rp = (re) => Number((a.match(re)?.[1] ?? '0').replace(/\./g, ''));
          return { name: a.split(',')[0], profit: rp(/Keuntungan diterima Rp([\d.]+)/), pending: rp(/keuntungannya Rp([\d.]+) masuk setelah lunas/), debt: rp(/sisa hutang Rp([\d.]+)/) };
        }),
    );
    const named = byProfit.filter((r) => r.name !== 'Pembeli Tanpa Nama');
    const rank = (r) => (r.profit > 0 ? 0 : r.pending > 0 ? 1 : 2);
    const value = (r) => [r.profit, r.pending, 0][rank(r)];
    ok(
      `${tag} Y-03 Keuntungan terbesar: diterima → menunggu lunas → tanpa keuntungan`,
      named.length === byProfit.length && named.every((r, i) => i === 0 || rank(named[i - 1]) < rank(r) || (rank(named[i - 1]) === rank(r) && value(named[i - 1]) >= value(r))),
      named.map((r) => `${r.name}:${r.profit}/${r.pending}/${r.debt}`).join(' | '),
    );
    // Log Q-374: keuntungan yang menunggu ditulis di bawah Sisa hutang, bukan baris sendiri
    if (byProfit.some((r) => r.pending > 0)) ok(`${tag} Y-03 "Keuntungannya Rp… masuk setelah lunas" tampil`, (await has('masuk setelah lunas')) && !(await has('Keuntungan menunggu lunas')));
    await page.screenshot({ path: 'shots/y03-bawaan-' + mode + '-' + w + '.png' });
    await press('Urutkan');
    await sleep(800);
    await press('Nama A–Z');
    await sleep(1200);
    const order = await page.evaluate(() => [...document.querySelectorAll('[role=button]')].map((e) => e.getAttribute('aria-label') || '').filter((a) => /, Total Pembelian /.test(a)).map((a) => a.split(',')[0]));
    ok(`${tag} Y-03: urut Nama A–Z (hanya pelanggan)`, !order.includes('Pembeli Tanpa Nama') && order.every((n, i, a) => i === 0 || a[i - 1].localeCompare(n, 'id') <= 0), order.join(' | '));
    // Tautan Pembeli tanpa nama → Detail Pembeli Tanpa Nama (tanpa [Ubah] data pelanggan, Log Q-376), lalu kembali
    await press('Lihat pembeli tanpa nama, ');
    await sleep(1500);
    const anonText = await text();
    ok(`${tag} tautan Pembeli tanpa nama → detailnya`, page.url().includes('/y04') && page.url().includes('tanpa-nama') && anonText.includes('Pembeli Tanpa Nama') && !(await page.evaluate(() => !!document.querySelector('[aria-label="Ubah data pelanggan"]'))), page.url());
    await press('Kembali', true);
    await sleep(1200);
    await page.screenshot({ path: `shots/y03-urut-${mode}-${w}.png` });
    await press('Siti Aminah');
    await sleep(1500);
    t = await text();
    ok(`${tag} Y-04 Detail: metrik + [Ubah] di samping nama + riwayat transaksi`, t.includes('Siti Aminah') && (await page.evaluate(() => !!document.querySelector('[aria-label="Ubah data pelanggan"]'))) && t.includes('Keuntungan diterima') && t.includes('Riwayat transaksi') && /Keuntungan Rp/.test(t));
    await layout(`${tag} Y-04`);

    // 3. Periode kedua: Tanggal Mulai otomatis terkunci = sehari setelah periode pertama selesai (Log Q-211)
    await open('/y02');
    const nextStart = new Date(endA.getFullYear(), endA.getMonth(), endA.getDate() + 1);
    ok(`${tag} Y-02 periode kedua: Tanggal Mulai terkunci ${longDate(nextStart)} + keterangan`, (await has(longDate(nextStart))) && (await has('Mulai sehari setelah')) && !(await has('Pilih Tanggal Mulai')));
    // Simpan periode kedua (Belum Dimulai) → bisa diubah lewat [Ubah Periode] (§5.2), Tanggal Mulai tetap terkunci
    await press('Satu tahun');
    await sleep(400);
    await press('Simpan', true);
    await sleep(1200);
    // Bawaan tetap periode Aktif; periode kedua dipilih lewat pilihan Periode (di alamat `?periode=`)
    await open('/y01');
    ok(`${tag} Loyalitas tetap membuka periode Aktif`, await has(' · Aktif'));
    const second = await page.evaluate(() => JSON.parse(localStorage.getItem('db.loyaltyPeriods') || '[]').at(-1));
    // Bug pemilik 23/11/2026 (Log Q-373): setelah membuat periode baru, periode lain di lembar Pilih periode tidak bisa
    // terpilih (alamat `?periode=` berganti tetapi isi halaman tetap). Pilih periode kedua, lalu kembali ke periode pertama
    const shownPeriod = () => page.evaluate(() => (document.querySelector('[aria-label^="Pilih periode, sekarang "]')?.getAttribute('aria-label') || '').replace('Pilih periode, sekarang ', '').replace(/⁠/g, ''));
    for (const [target, status] of [[second.name, ' · Belum Dimulai'], [nameA, ' · Aktif']]) {
      await press('Pilih periode');
      await sleep(700);
      await press(target);
      await sleep(1000);
      ok(`${tag} Pilih periode → ${target} tampil (${status.slice(3)})`, (await shownPeriod()) === target && (await has(status)), await shownPeriod());
    }
    // ✏ di lembar Pilih periode (Log Q-320): periode Aktif yang sudah punya periode sesudahnya → diminta menghapus itu dulu
    await press('Pilih periode');
    await sleep(700);
    ok(`${tag} lembar Pilih periode: ✏ untuk periode Aktif dan Belum Dimulai`, (await press(`Ubah ${nameA}`)) !== false);
    await sleep(600);
    ok(`${tag} ✏ periode Aktif yang punya periode sesudahnya → dialog hapus periode sesudahnya`, (await has('Hapus dulu periode sesudahnya')) && (await has(`Hapus ${second.name}`)));
    await press('Batal', true);
    await sleep(500);
    await press('Pilih periode');
    await sleep(700);
    ok(`${tag} ✏ periode kedua (Belum Dimulai, terakhir) → Ubah Periode`, await press(`Ubah ${second.name}`));
    await sleep(1200);
    ok(`${tag} Ubah Periode: judul, Tanggal Mulai tetap terkunci, nama tersimpan`, (await has('Ubah Periode Loyalitas')) && (await has(longDate(nextStart))) && !(await has('Pilih Tanggal Mulai')));
    await press('Simpan', true);
    await sleep(1000);
    ok(`${tag} Ubah Periode simpan → diubah`, await has('diubah.'));
    // Hapus periode Belum Dimulai terakhir (Log Q-320): diarsip, hilang dari daftar
    await press('Pilih periode');
    await sleep(700);
    await press(`Ubah ${second.name}`);
    await sleep(1200);
    await press('Hapus Periode', true);
    await sleep(600);
    await press('Hapus', true);
    await sleep(1200);
    const left = await page.evaluate(() => JSON.parse(localStorage.getItem('db.loyaltyPeriods') || '[]'));
    ok(`${tag} Hapus Periode → diarsip, tidak tampil lagi`, left.find((x) => x.id === second.id)?.archivedAt && (await has(' · Aktif')), JSON.stringify(left.map((x) => [x.name, !!x.archivedAt])));

    await open('/u01');
    ok(`${tag} Dashboard: tile Loyalitas "Periode berakhir …"`, await has('Periode berakhir'));

    // 4. Periode yang sudah Selesai (berakhir kemarin, ditulis langsung) mengunci transaksi bertanggal di dalamnya (§5.2)
    const tx = await page.evaluate(() => {
      const today = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
      return JSON.parse(localStorage.getItem('db.transactions') || '[]').find((x) => x.status === 'VALID' && new Date(x.createdAt) < today);
    });
    const d = new Date(tx.createdAt);
    const lalu = { id: 'uji-lalu', name: 'Periode Uji Lalu', start: key(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)), end: key(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) };
    await page.evaluate((p) => localStorage.setItem('db.loyaltyPeriods', JSON.stringify([p])), lalu);
    await open(`/t13?id=${tx.id}`);
    t = await text();
    ok(`${tag} transaksi di periode Selesai terkunci: tanpa Edit/Batalkan + penjelasan`, t.includes('terkunci') && t.includes('Periode Uji Lalu') && !(await press('Edit Transaksi', true)) && !(await press('Batalkan Transaksi', true)));
    await layout(`${tag} T-13 terkunci`);
    // Hanya periode Selesai: Loyalitas membuka periode Selesai terakhir (pengganti halaman Arsip, Log Q-242)
    await open('/y01');
    ok(`${tag} hanya periode Selesai → dibuka periode itu, tanpa Tambah Pelanggan`, (await has('Periode Uji Lalu')) && (await has(' · Selesai')) && !(await has('Tambah Pelanggan')));
    await layout(`${tag} Y-01 periode Selesai`);
    await ctx.close();
  }
}
console.log(out.join('\n'));
await browser.close();

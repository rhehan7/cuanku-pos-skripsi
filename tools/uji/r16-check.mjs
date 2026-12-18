// Gambar layar halaman utama (Modern 393) untuk tinjauan tampilan "clean" (Log Q-260). Pakai: node shots-clean.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const BASE = 'http://localhost:8081';
const checker = fs.readFileSync(new URL('./layout-check.js', import.meta.url), 'utf8');
const ROUTES = [
  '/u01', '/u02', '/u03', '/u04', '/p01', '/p01?tab=menipis', '/p04', '/p04?label=tepi', '/p05', '/p06', '/p12', '/p09', '/p09?contoh=1', '/p09?riwayat=1',
  '/t01', '/t05', '/t08', '/t10', '/t11', '/t12', '/t13', '/t16', '/t17', '/t19', '/t20',
  '/l01', '/l03', '/l04', '/l05', '/l05?jenis=masuk&varian=a', '/l05?jenis=masuk&varian=b', '/l06', '/l06-pembelian', '/l07', '/l08?akun=QRIS&macam=cicilan',
  '/r01?tab=rencana', '/r02', '/r05-mulai', '/l08?macam=mdr', '/r01?tab=sedang', '/r01?tab=riwayat', '/r04-stok', '/r04-stok?sesi=semua', '/y01', '/y02', '/y03',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
const click = (prefix, exact = false) =>
  page.evaluate(
    (p, exact) => {
      const all = [...document.querySelectorAll('[role=button]')].filter((e) => {
        const a = (e.getAttribute('aria-label') || e.innerText || '').trim();
        return e.getClientRects().length && (exact ? a === p : a.startsWith(p));
      });
      all.at(-1)?.click();
      return all.length > 0;
    },
    prefix,
    exact,
  );

await page.setViewport({ width: 393, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto(`${BASE}/u02`, { waitUntil: 'networkidle0' });
await page.evaluate(() => localStorage.clear());
await page.goto(`${BASE}/p01`, { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi 13 produk contoh');
await sleep(800);
const shop = async (finish) => {
  await page.goto(`${BASE}/p01?tab=menipis`, { waitUntil: 'networkidle0' });
  await sleep(900);
  const boxes = await page.$$('[role=checkbox]');
  let n = 0;
  for (const b of boxes) {
    // Belanja selesai 2 produk, belanja berjalan 1 produk; [Pilih semua] dan produk yang sudah diurus dilewati (produk yang
    // sedang/sudah dibeli tidak bisa direncanakan lagi, Log Q-305)
    if (n >= (finish ? 2 : 1)) break;
    if (await b.evaluate((e) => e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length > 0 && !/^Pilih semua|Sudah ada di Rencana Belanja|Sedang dibelanjakan|belum masuk stok/.test(e.getAttribute('aria-label') || ''))) {
      await b.click();
      n++;
      await sleep(150);
    }
  }
  await click('Masukkan ke Rencana Belanja');
  await sleep(600);
  await page.goto(`${BASE}/r01`, { waitUntil: 'networkidle0' });
  await sleep(800);
  // [Mulai Belanja] → halaman Mulai Belanja (Log Q-230) → [Mulai Belanja] di sana
  await click('Mulai Belanja');
  await sleep(900);
  await click('Mulai Belanja');
  await sleep(900);
  if (finish) {
    await click('Selesaikan Belanja');
    await sleep(500);
    await click('Selesaikan', true);
    await sleep(900);
    if (!page.url().includes('tab=riwayat')) console.log('GAGAL menyiapkan riwayat belanja');
  }
};
await shop(true);
await shop(false);
await shop(false);
const done = await page.evaluate(() => JSON.parse(localStorage.getItem('db.shoppingSessions') || '[]').find((x) => x.status === 'SELESAI')?.id);
ROUTES[ROUTES.indexOf('/r04-stok')] = `/r04-stok?sesi=${done}`;
// Ronde 16 (pemilik 18/11/2026, Log Q-271, Q-273): ukuran pasti yang dikeluhkan pemilik diperiksa dengan angka, bukan mata.
await page.goto(BASE + '/t12', { waitUntil: 'networkidle0' });
await sleep(800);
await click('Isi transaksi contoh');
await sleep(1500);
let bad = 0;
const ok = (name, cond, info = '') => { if (!cond) bad++; console.log((cond ? 'OK    ' : 'GAGAL ') + name + (cond ? '' : ' ' + info)); };
const go = async (p) => { await page.goto(BASE + p, { waitUntil: 'networkidle0' }); await sleep(1000); };
for (const w of [393, 360]) {
  await page.setViewport({ width: w, height: 780, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  for (const mode of ['modern', 'klasik']) {
    const tag = `${mode} @${w}`;
    await page.evaluate((m) => localStorage.setItem('setting.tampilan', m), mode);

    // (h) Label garis tepi: latar putih mulai tepat di garis tepi atas kolom (Modern; Klasik label di atas kolom)
    if (mode === 'modern') {
      await go('/r05-mulai');
      await click('Belanja baru di toko lain', true);
      await sleep(400);
      const gap = await page.evaluate(() => {
        const label = [...document.querySelectorAll('div')].find((d) => d.childElementCount <= 1 && (d.innerText || '').trim() === 'Nama toko (tidak wajib)' && getComputedStyle(d.parentElement).position === 'absolute');
        const holder = label.closest('[style*="absolute"]') ?? label.parentElement;
        const white = [...holder.children].find((c) => getComputedStyle(c).position === 'absolute' && getComputedStyle(c).backgroundColor === 'rgb(255, 255, 255)');
        const input = [...document.querySelectorAll('input')].find((i) => i.placeholder === 'Contoh: Pasar Induk');
        let box = input.parentElement;
        while (box && parseFloat(getComputedStyle(box).borderTopWidth) === 0) box = box.parentElement;
        return { whiteTop: white?.getBoundingClientRect().top, borderTop: box?.getBoundingClientRect().top };
      });
      ok(`${tag} label "Nama toko": latar putih mulai tepat di garis tepi kolom`, gap.whiteTop !== undefined && Math.abs(gap.whiteTop - gap.borderTop) < 0.6, JSON.stringify(gap));
    }

    // (Q-275 b) Angka bulat 20 dp di sudut kanan atas setiap segmen bertanda angka, menumpang garis tepi atas; label tab
    // "Sedang Belanja" terpilih paling banyak 2 baris
    await go('/r01?tab=sedang');
    const badges = await page.evaluate(() =>
      [...document.querySelectorAll('[role=radio]')]
        .filter((tab) => /, \d+ /.test(tab.getAttribute('aria-label') || ''))
        .map((tab) => {
          const r = tab.getBoundingClientRect();
          const n = (tab.getAttribute('aria-label') || '').match(/, (\d+) /)[1];
          const circle = [...document.querySelectorAll('div')]
            .filter((d) => d.childElementCount === 0 && d.innerText.trim() === n && !tab.contains(d))
            .map((d) => d.parentElement.getBoundingClientRect())
            .find((c) => c.left >= r.left - 1 && c.right <= r.right + 8 && Math.abs(c.top + c.height / 2 - r.top) < 4);
          const label = [...tab.querySelectorAll('div')].filter((d) => d.childElementCount === 0 && d.innerText.trim()).at(-1);
          const lines = Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight));
          return { tab: (tab.getAttribute('aria-label') || '').split(',')[0], size: circle?.height, lines };
        }),
    );
    ok(
      `${tag} angka bulat 20 dp di sudut kanan atas tiap tab (${badges.map((b) => b.tab).join(', ')})`,
      badges.length > 0 && badges.every((b) => b.size !== undefined && Math.abs(b.size - 20) < 0.6),
      JSON.stringify(badges),
    );
    ok(`${tag} label tab paling banyak 2 baris`, badges.every((b) => b.lines <= 2), JSON.stringify(badges));

    // (Q-271) Nama toko tertulis tepat sekali (satu belanja: baris 📍; beberapa: chip terpilih saja), [Ubah nama toko] tetap ada
    await go('/r01?tab=sedang');
    const once = await page.evaluate(() => {
      const t = document.body.innerText;
      return { count: t.split('Toko belum ditulis').length - 1, edit: [...document.querySelectorAll('[aria-label="Ubah nama toko"]')].some((e) => e.getClientRects().length) };
    });
    ok(`${tag} nama toko tertulis tepat sekali (+ [Ubah nama toko])`, once.edit && once.count === 1, JSON.stringify(once));

    // (e, f) Riwayat: latar A; baris pertama menempel ke pita; jarak setelah baris terakhir satu hari
    await go('/t12');
    const list = await page.evaluate(() => {
      const band = [...document.querySelectorAll('[role=heading]')].find((e) => (e.innerText || '').includes('Hari ini ·'));
      const rows = [...document.querySelectorAll('[role=button]')].filter((e) => /^\d\d:\d\d/.test((e.getAttribute('aria-label') || '')) && e.getClientRects().length);
      let bg = band; while (bg && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)') bg = bg.parentElement;
      const root = [...document.querySelectorAll('div')].find((d) => getComputedStyle(d).backgroundColor === 'rgb(233, 239, 240)' && d.getBoundingClientRect().height > 600);
      const last = rows.at(-1).getBoundingClientRect();
      // Jarak antarkelompok hari = jarak tampak dari baris terakhir hari pertama ke pita hari berikutnya (Log Q-300: dibagi
      // antara margin baris terakhir dan isian kecil di atas pita)
      const r = band.getBoundingClientRect();
      const band2 = [...document.querySelectorAll('[role=heading]')].find((e) => e !== band && /·/.test(e.innerText || '') && e.getBoundingClientRect().top > r.bottom);
      const b2 = band2?.getBoundingClientRect();
      const lastOfDay1 = b2 ? rows.filter((e) => e.getBoundingClientRect().bottom <= b2.top + 0.5).at(-1)?.getBoundingClientRect() : null;
      return {
        gapTop: rows[0].getBoundingClientRect().top - r.bottom,
        // Data satu hari saja: tidak ada pita kedua, jadi jarak antarkelompok tidak bisa diukur (null)
        groupGap: b2 && lastOfDay1 ? b2.top - lastOfDay1.bottom : null,
        // Pita pertama tanpa isian atas: jaraknya sudah dari blok cari (Log Q-513)
        firstBandPad: parseFloat(getComputedStyle(band.parentElement).paddingTop),
        sameWidth: Math.abs(rows[0].getBoundingClientRect().left - r.left) < 1.1 && Math.abs(rows[0].getBoundingClientRect().right - r.right) < 1.1,
        radius: parseFloat(getComputedStyle(band).borderTopLeftRadius),
        hasA: !!root,
      };
    });
    ok(`${tag} Riwayat latar A`, list.hasA, JSON.stringify(list));
    // Modern: baris menyatu dengan pita (satu kartu); Klasik: kartu timbul terpisah, jarak kecil 4 dp
    ok(`${tag} Riwayat: baris pertama menempel ke pita (jarak ${list.gapTop.toFixed(1)})`, mode === 'modern' ? Math.abs(list.gapTop) < 1.1 : list.gapTop >= 3 && list.gapTop <= 5.5, JSON.stringify(list));
    ok(`${tag} Riwayat: pita bersudut bulat, selebar barisnya`, list.radius >= 8 && list.sameWidth, JSON.stringify(list));
    if (list.groupGap !== null) ok(`${tag} Riwayat: jarak antarkelompok hari di atas pita`, list.groupGap >= 12, JSON.stringify(list));
    ok(`${tag} Riwayat: pita pertama tanpa jarak atas tambahan`, list.firstBandPad === 0, JSON.stringify(list));

    // (d) Baris periode halaman rincian: baris polos tanpa bingkai, setinggi minimal 48 dp, tanda ▼ setelah teks
    // (pemilik 19/11/2026, Log Q-298; menggantikan tombol [Ubah] berbingkai Q-273 d)
    await go('/l05?jenis=masuk');
    const ubah = await page.evaluate(() => {
      const b = [...document.querySelectorAll('[aria-label="Ubah periode"]')].find((e) => e.getClientRects().length);
      return b ? { border: parseFloat(getComputedStyle(b).borderTopWidth) || 0, height: b.getBoundingClientRect().height, text: b.innerText } : null;
    });
    // Tinggi tampak 40 dp + area sentuh tambahan (hitSlop) = 48 dp (Log Q-300)
    ok(`${tag} baris periode polos, tinggi ≥ 40, ada tanggal`, !!ubah && ubah.border === 0 && ubah.height >= 39.5 && /November|Oktober|Desember|\d{4}/.test(ubah.text), JSON.stringify(ubah));

    // (Q-275 a) Detail Transaksi Modern: [Batalkan] [Edit] berdampingan selebar isi halaman, sama lebar & sama tinggi
    if (mode === 'modern') {
      await go('/t13');
      const pair = await page.evaluate(() => {
        const r = (l) => [...document.querySelectorAll(`[aria-label="${l}"]`)].find((e) => e.getClientRects().length)?.getBoundingClientRect();
        const a = r('Batalkan Transaksi');
        const b = r('Edit Transaksi');
        return a && b ? { left: a.left, right: b.right, wa: a.width, wb: b.width, ha: a.height, hb: b.height, gap: b.left - a.right } : null;
      });
      ok(
        // Sejak Log Q-317: berikon, lebar mengikuti label (boleh beda), tetap selebar layar dan sama tinggi
        `${tag} [Batalkan] [Edit] selebar layar, sama tinggi`,
        !!pair && Math.abs(pair.left - 16) < 1 && Math.abs(pair.right - (w - 16)) < 1 && Math.abs(pair.ha - pair.hb) < 1,
        JSON.stringify(pair),
      );
    }
  }
}
await browser.close();
console.log(bad ? bad + ' GAGAL' : 'Semua OK');

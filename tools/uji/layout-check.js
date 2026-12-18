// Pemeriksa tata letak untuk pratinjau web Cuanku PoS (dijalankan di halaman).
// Melaporkan: halaman bisa digeser ke samping, elemen keluar layar, teks terpotong, kata patah.
// `minButtonWidth` (bawaan 100): batas lebar tombol yang dibandingkan tingginya; sapuan responsif memakai 56 supaya
// tombol cepat kecil sebaris (mis. Pembayaran) ikut diperiksa (Log Q-370)
window.__layoutCheck = function (label, minButtonWidth = 100) {
  const vw = window.innerWidth;
  const issues = [];
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).opacity !== '0';
  };
  const inHScroll = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true;
    }
    return false;
  };
  if (document.documentElement.scrollWidth > vw + 1) issues.push(`halaman melebar ${document.documentElement.scrollWidth}px > ${vw}px`);

  // Elemen interaktif & teks yang keluar dari layar
  document.querySelectorAll('[role=button],[role=radio],input,[role=alert]').forEach((el) => {
    if (!visible(el) || inHScroll(el)) return;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) issues.push(`keluar layar: ${(el.getAttribute('aria-label') || el.innerText || '').slice(0, 30)}`);
  });

  // Tombol berdampingan harus sama tinggi (pemilik 31/10, 04/11, 12/11/2026; terulang di Sedang Belanja karena hanya
  // diingat, tidak diperiksa): dua tombol lebar (≥ minButtonWidth px) di baris yang sama (tumpang tindih tegak ≥ 50%, berjarak
  // mendatar < 48 px, bukan tombol di dalam tombol) yang tingginya berbeda > 2 px dilaporkan.
  // Tombol yang tersembunyi (keypad tertutup: digeser ke bawah layar, pointer-events none) tidak dihitung
  const wide = [...document.querySelectorAll('[role=button]')].filter((el) => {
    const r = el.getBoundingClientRect();
    if (!(visible(el) && r.width >= minButtonWidth && getComputedStyle(el).pointerEvents !== 'none' && r.bottom > 0 && r.top < window.innerHeight)) return false;
    // Tombol yang tertutup lapisan lain (kartu di belakang dialog) tidak dibandingkan: titik tengahnya harus mengenai tombol itu
    const cx = Math.min(Math.max(r.left + r.width / 2, 0), window.innerWidth - 1);
    const cy = Math.min(Math.max(r.top + r.height / 2, 0), window.innerHeight - 1);
    const hit = document.elementFromPoint(cx, cy);
    return !!hit && el.contains(hit);
  });
  for (let i = 0; i < wide.length; i++) {
    for (let j = i + 1; j < wide.length; j++) {
      const a = wide[i];
      const b = wide[j];
      if (a.contains(b) || b.contains(a)) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const overlapY = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      const gapX = Math.max(ra.left, rb.left) - Math.min(ra.right, rb.right);
      if (overlapY < 0.5 * Math.min(ra.height, rb.height) || gapX < 0 || gapX >= 48) continue;
      if (Math.abs(ra.height - rb.height) > 2) {
        const name = (el) => (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').slice(0, 24);
        issues.push(`tombol beda tinggi: "${name(a)}" ${Math.round(ra.height)} vs "${name(b)}" ${Math.round(rb.height)}`);
      }
    }
  }

  // Teks daun: terpotong (elipsis) atau satu kata yang patah ke beberapa baris
  document.querySelectorAll('div,span').forEach((el) => {
    if (el.children.length || !visible(el) || el.closest('.visually-hidden')) return;
    const text = (el.innerText || '').trim();
    if (text.length < 2) return;
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && (cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis')) {
      issues.push(`teks terpotong: "${text.slice(0, 30)}"`);
    }
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
    const lines = Math.round(el.getBoundingClientRect().height / lh);
    if (lines > 1 && !/\s/.test(text)) issues.push(`kata patah: "${text.slice(0, 20)}" (${lines} baris)`);
  });
  // Setiap potongan teks (termasuk teks langsung di <button>/<a>): kata yang menempati lebih dari satu baris
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || el.closest('.visually-hidden') || !visible(el) || inHScroll(el)) continue;
    // Tanda hubung boleh jadi tempat ganti baris ("minggu-|minggu"); kode memakai penyambung U+2060 (noBreak)
    const re = /[^\s-]{2,}/g;
    for (let m = re.exec(n.data); m; m = re.exec(n.data)) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      if (tops.size > 1) issues.push(`kata patah: "${m[0].slice(0, 20)}" (${tops.size} baris)`);
    }
  }
  return `${label} @${vw}: ${issues.length ? [...new Set(issues)].join('; ') : 'OK'}`;
};
'ok';

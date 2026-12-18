// Font ikon ringkas (Log Q-362) vs font MaterialCommunityIcons asli: setiap ikon di peta digambar dengan kedua font di
// kanvas (48 px) lalu pikselnya dibandingkan. Harus sama persis (letak dan bentuk). Pakai: node ikon-banding.mjs
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';

const app = new URL('../../app/', import.meta.url);
const original = fs.readFileSync(new URL('node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf', app)).toString('base64');
const small = fs.readFileSync(new URL('assets/fonts/cuanku-icons.ttf', app)).toString('base64');
const glyphs = Object.fromEntries([...fs.readFileSync(new URL('src/components/iconGlyphs.ts', app), 'utf8').matchAll(/'([a-z0-9-]+)': (\d+)/g)].map((m) => [m[1], Number(m[2])]));

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
const res = await page.evaluate(
  async (original, small, glyphs) => {
    const load = async (name, b64) => {
      const face = new FontFace(name, `url(data:font/ttf;base64,${b64})`);
      await face.load();
      document.fonts.add(face);
    };
    await load('Asli', original);
    await load('Ringkas', small);
    const draw = (family, code) => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const g = c.getContext('2d');
      g.font = `48px ${family}`;
      g.textBaseline = 'top';
      g.fillText(String.fromCodePoint(code), 8, 8);
      return g.getImageData(0, 0, 64, 64).data;
    };
    const different = [];
    for (const [name, code] of Object.entries(glyphs)) {
      const a = draw('Asli', code);
      const b = draw('Ringkas', code);
      let diff = 0;
      let ink = 0;
      for (let i = 3; i < a.length; i += 4) {
        if (a[i] !== b[i]) diff++;
        if (a[i] > 0) ink++;
      }
      // `blank` memang ikon kosong (tanpa tinta); ikon lain tanpa tinta = tidak ikut terpotong ke font ringkas
      if (diff > 0 || (ink === 0 && name !== 'blank')) different.push(`${name} (beda ${diff} piksel, tinta ${ink})`);
    }
    return { total: Object.keys(glyphs).length, different };
  },
  original,
  small,
  glyphs,
);
await browser.close();
console.log(`${res.total} ikon dibandingkan; berbeda: ${res.different.length}`);
for (const d of res.different) console.log('  GAGAL', d);

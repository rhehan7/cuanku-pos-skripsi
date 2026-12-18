# Tulisan "Cuanku PoS" di gambar pembuka (splash) Android sebagai gambar vektor (Log Q-527).
#
# Kenapa: gambar pembuka Android 12+ hanya bisa memuat satu gambar (drawable), bukan teks dengan font. Gambar PNG ikut diperkecil
# sistem (layar 440 dpi memakai gambar 480 dpi) sehingga tulisannya tampak kabur. Gambar vektor digambar ulang tajam di ukuran
# berapa pun. Bentuk hurufnya diambil langsung dari font judul aplikasi (Plus Jakarta Sans Bold), termasuk jarak antarhurufnya
# (kerning), jadi sama persis dengan tulisan di halaman lain.
#
# Hasil: app/assets/splash-tulisan.xml (dipasang plugin expo-splash-screen, `android.drawable.icon` di app.json).
# Pakai: python -X utf8 tools/splash-tulisan.py   (butuh fontTools: pip install fonttools)
import pathlib

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT = ROOT / 'app/node_modules/@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf'
OUT = ROOT / 'app/assets/splash-tulisan.xml'
TEXT = 'Cuanku PoS'
# Warna utama aplikasi (token primary)
COLOR = '#006874'
# Kanvas ikon gambar pembuka Android 12: 288 dp, yang terlihat hanya lingkaran 192 dp di tengahnya. Lebar tulisan 176 dp supaya
# tetap di dalam lingkaran itu (sama dengan gambar PNG sebelumnya)
CANVAS = 288
TEXT_WIDTH = 176

font = TTFont(FONT)
cmap = font.getBestCmap()
glyphs = font.getGlyphSet()
names = [cmap[ord(ch)] for ch in TEXT]


def pair_kerning():
    """Kerning pasangan huruf dari tabel GPOS (PairPos format 1 dan 2), dalam satuan font."""
    kern = {}
    if 'GPOS' not in font:
        return kern
    for lookup in font['GPOS'].table.LookupList.Lookup:
        for sub in lookup.SubTable:
            if lookup.LookupType == 9:
                sub = sub.ExtSubTable
            if getattr(sub, 'LookupType', lookup.LookupType) != 2:
                continue
            covered = sub.Coverage.glyphs
            for left, right in zip(names, names[1:]):
                if left not in covered or (left, right) in kern:
                    continue
                if sub.Format == 1:
                    for record in sub.PairSet[covered.index(left)].PairValueRecord:
                        if record.SecondGlyph == right and record.Value1 is not None:
                            kern[(left, right)] = getattr(record.Value1, 'XAdvance', 0) or 0
                elif sub.Format == 2:
                    class1 = sub.ClassDef1.classDefs.get(left, 0)
                    class2 = sub.ClassDef2.classDefs.get(right, 0)
                    value = sub.Class1Record[class1].Class2Record[class2].Value1
                    if value is not None and getattr(value, 'XAdvance', 0):
                        kern[(left, right)] = value.XAdvance
    return kern


kern = pair_kerning()
# Posisi tiap huruf (satuan font) dari lebar huruf + kerning
positions, x = [], 0
for index, name in enumerate(names):
    positions.append(x)
    x += font['hmtx'][name][0] + (kern.get((name, names[index + 1]), 0) if index + 1 < len(names) else 0)
# Lebar tinta sebenarnya (tanpa ruang kosong di kiri huruf pertama dan kanan huruf terakhir)
first_left = font['hmtx'][names[0]][1]
last = names[-1]
last_right = positions[-1] + glyphs[last].width - (font['hmtx'][last][0] - font['glyf'][last].xMax) if 'glyf' in font else x
ink_width = last_right - first_left
scale = TEXT_WIDTH / ink_width
# Huruf besar (tinggi "C") di tengah tegak kanvas
cap_height = font['OS/2'].sCapHeight
offset_x = (CANVAS - TEXT_WIDTH) / 2 - first_left * scale
baseline = CANVAS / 2 + cap_height * scale / 2

paths = []
for name, position in zip(names, positions):
    pen = SVGPathPen(glyphs, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.'))
    # Satuan font (sumbu y ke atas) → dp kanvas (sumbu y ke bawah)
    glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, offset_x + position * scale, baseline)))
    if pen.getCommands():
        paths.append(pen.getCommands())

OUT.write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n'
    '<!-- DIBUAT OTOMATIS oleh tools/splash-tulisan.py (Log Q-527), jangan diubah manual. -->\n'
    f'<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="{CANVAS}dp" android:height="{CANVAS}dp"'
    f' android:viewportWidth="{CANVAS}" android:viewportHeight="{CANVAS}">\n'
    f'  <path android:fillColor="{COLOR}" android:pathData="{" ".join(paths)}" />\n'
    '</vector>\n',
    encoding='utf-8',
)
print(f'{OUT.relative_to(ROOT)}: {len(paths)} huruf, kerning {len(kern)} pasangan, skala {scale:.4f}')

# Font ikon ringkas Cuanku (Log Q-362): dari 7.448 ikon MaterialCommunityIcons hanya yang dipakai aplikasi yang ikut paket.
#
# Kenapa: peta nama ikon MaterialCommunityIcons (±217 KB) ikut kode JS dan dibaca setiap aplikasi dibuka, dan font
# lengkapnya (±1,3 MB) ikut APK; aplikasi hanya memakai ±150 ikon.
#
# Cara kerja: semua teks '...' / "..." di app/src yang sama dengan nama ikon MaterialCommunityIcons dianggap ikon yang
# dipakai (lebih baik kelebihan beberapa ikon daripada kurang). Hasilnya:
#   - app/assets/fonts/cuanku-icons.ttf          font berisi ikon itu saja
#   - app/src/components/iconGlyphs.ts           peta nama → kode huruf (tipe IconName diambil dari sini)
#
# Jalankan ulang setiap kali memakai ikon BARU: typecheck menolak nama ikon yang belum ada di peta, jadi tidak mungkin
# terlewat diam-diam.   Pakai:  python -X utf8 tools/ikon-ringkas.py   (butuh fontTools: pip install fonttools)
import json, os, pathlib, re, subprocess
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
VENDOR = ROOT / 'app/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons'
FONT_IN = VENDOR / 'Fonts/MaterialCommunityIcons.ttf'
MAP_IN = VENDOR / 'glyphmaps/MaterialCommunityIcons.json'
FONT_OUT = ROOT / 'app/assets/fonts/cuanku-icons.ttf'
MAP_OUT = ROOT / 'app/src/components/iconGlyphs.ts'

glyphs = json.loads(MAP_IN.read_text(encoding='utf8'))


def write_map(names):
    lines = ',\n'.join(f"  '{n}': {glyphs[n]}" for n in names)
    MAP_OUT.write_text(
        '// DIBUAT OTOMATIS oleh tools/ikon-ringkas.py (Log Q-362), jangan diubah manual. Ikon baru → jalankan ulang skripnya.\n'
        '// Peta nama ikon MaterialCommunityIcons yang dipakai aplikasi → kode huruf di font app/assets/fonts/cuanku-icons.ttf.\n'
        f'export const ICON_GLYPHS = {{\n{lines},\n}} as const;\n',
        encoding='utf8',
    )


# Kandidat = teks '...' yang sama dengan nama ikon DAN dipakai sebagai ikon di barisnya (icon / name= / IconName / LineIcon /
# chevron). Dulu semua teks yang kebetulan bernama ikon ikut ('android', 'web', 'menu', 'delete', 'numeric'…), sehingga
# ±27 ikon tak terpakai ikut font (pemilik 05/12/2026, Log Q-481: "ikon … gak dipake, langsung dihapus lagi!")
ICON_CONTEXT = re.compile(r'icon|Icon|name=|name:|glyph|chevron')
used = set()
for f in (ROOT / 'app/src').rglob('*.ts*'):
    if f.name == MAP_OUT.name:
        continue
    for line in f.read_text(encoding='utf8').splitlines():
        if not ICON_CONTEXT.search(line):
            continue
        for name in re.findall(r"""['"]([a-z0-9]+(?:-[a-z0-9]+)*)['"]""", line):
            if name in glyphs:
                used.add(name)

# Ikon yang ditulis jauh dari kata "icon" (mis. nilai Record<Tempat, IconName>) ditemukan typecheck: nama yang ditolak
# sebagai IconName ditambahkan, diulang sampai typecheck bersih. Dengan begitu tidak ada ikon terpakai yang terlewat,
# dan tidak ada ikon tak terpakai yang ikut.
NODE22 = ''  # isi folder Node 22 bila Node di PATH bukan versi 22
env = dict(os.environ, PATH=NODE22 + os.pathsep + os.environ.get('PATH', ''))
for _ in range(6):
    write_map(sorted(used))
    result = subprocess.run('npx tsc --noEmit', cwd=ROOT / 'app', env=env, shell=True, capture_output=True, text=True,
                            encoding='utf8', errors='replace', creationflags=0x08000000)
    missing = {n for n in re.findall(r"Type '\"([a-z0-9-]+)\"' is not assignable", result.stdout) if n in glyphs} - used
    if not missing:
        if result.returncode != 0:
            print('Typecheck masih gagal karena hal lain (bukan nama ikon):\n' + result.stdout[-1500:])
        break
    used |= missing
names = sorted(used)

# Font hanya dengan kode huruf ikon yang dipakai; tabel tata letak lain tidak dibutuhkan ikon
options = subset.Options()
options.layout_features = []
options.name_IDs = ['*']
options.notdef_outline = True
font = TTFont(str(FONT_IN))
subsetter = subset.Subsetter(options)
subsetter.populate(unicodes=[glyphs[n] for n in names])
subsetter.subset(font)
# Letak gambar ikon di kotaknya harus sama dengan font asli. Font asli menulis jarak kiri (lsb) 0 untuk semua ikon dan
# menyalakan tanda head.flags bit 1 ("titik jarak kiri di x = 0"), sehingga posisi gambar diambil dari koordinatnya.
# Pemotong font mematikan tanda itu → gambar digeser ke tepi kiri kotak (› menempel ke tulisan, ⚙ bergeser). Maka tanda
# dikembalikan dan jarak kiri setiap ikon diisi sesuai koordinat gambarnya. Jarak kiri tidak bisa dibiarkan 0 seperti
# font asli: saat menyimpan, fontTools mematikan lagi tanda bit 1 bila ada jarak kiri yang tidak sama dengan koordinat
# gambar (dicoba 22/11/2026, Log Q-365).
font['head'].flags = TTFont(str(FONT_IN))['head'].flags
glyf, hmtx = font['glyf'], font['hmtx']
for glyph_name in font.getGlyphOrder():
    glyph = glyf[glyph_name]
    if glyph.numberOfContours != 0:
        glyph.recalcBounds(glyf)
        advance, _ = hmtx[glyph_name]
        hmtx[glyph_name] = (advance, glyph.xMin)
FONT_OUT.parent.mkdir(parents=True, exist_ok=True)
font.save(str(FONT_OUT))

write_map(names)
print(f'{len(names)} ikon; font {FONT_IN.stat().st_size:,} → {FONT_OUT.stat().st_size:,} byte; peta → {MAP_OUT.relative_to(ROOT)}')

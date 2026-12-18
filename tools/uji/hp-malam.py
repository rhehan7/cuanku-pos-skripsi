# Uji malam di HP (pemilik 03/12/2026, Log Q-204, Q-464): dijalankan sementara pemilik tidur, HP tersambung USB.
#   1. normal                : waktu buka halaman (Q-204, median 7×, kedua mode) + foto halaman utama
#   2. huruf-besar           : ukuran huruf sistem 1,15 → sapuan keyboard + foto
#   3. huruf-sangat-besar    : ukuran huruf 1,3 → semua alur A–I + foto
#   4. layar-kecil           : layar 360×640 dp (1080×1920 piksel, kerapatan 480) → semua alur + foto
#   5. kecil-sangat-besar    : layar 360×640 dp + huruf 1,3 (kasus terberat) → semua alur + foto
# Setiap konfigurasi menjalankan hp-uji-alur.py (data uji dipulihkan dulu, data asli pemilik dikembalikan di akhir).
#
# Pengaturan HP yang diubah HANYA ukuran huruf (settings system font_scale) dan ukuran/kerapatan layar (wm size/density),
# atas izin pemilik 03/12/2026. Nilai aslinya dibaca dulu dan SELALU dikembalikan: sesudah setiap konfigurasi dan di
# `finally` (juga bila skrip dihentikan dengan Ctrl+C atau ada galat).
#
# Pakai: python -X utf8 tools/uji/hp-malam.py [--hanya=normal,layar-kecil]   (hasil di tools/uji/shots/hp-malam/)
import os
import re
import subprocess
import sys
import time

ADB = 'adb'
SERIAL = 'NOMOR_SERI_HP'
NOWIN = 0x08000000
HERE = os.path.dirname(os.path.abspath(__file__))
PHOTO_DIR = os.path.join(HERE, 'shots', 'hp-malam')

# (nama, ukuran huruf atau None = asli, layar kecil?, argumen hp-uji-alur.py)
CONFIGS = [
    ('normal', None, False, ['--alur=', '--ukur']),
    ('huruf-besar', '1.15', False, ['--alur=I']),
    ('huruf-sangat-besar', '1.3', False, []),
    ('layar-kecil', None, True, []),
    ('kecil-sangat-besar', '1.3', True, []),
]
# Tahap yang hanya dijalankan bila disebut di --hanya (tidak ikut uji malam lengkap). cek-keypad: ukur cepat semua kolom
# berkeypad di kasus terberat (alur B C D E G, satu mode, tanpa foto), untuk menilai ruang judul + kolom + keterangan di atas
# keypad (pemilik 05/12/2026, Log Q-484)
# Halaman/alur tertentu saja: tambahkan --halaman=… / --alur=… (diteruskan ke hp-uji-alur.py, menggantikan isi tahapnya), mis.
#   hp-malam.py --hanya=foto-normal --halaman=riwayat,hutang --alur=CD --data-uji-di-hp
ON_REQUEST = [
    ('cek-keypad', '1.3', True, ['--alur=BCDEG', '--halaman=-']),
    # Sama dengan cek-keypad, tetapi huruf normal (layar kecil 360×640): bilah bawah Isi Jumlah ikut tertutup keypad (Q-492)
    ('cek-keypad-kecil', None, True, ['--alur=BCDEG', '--halaman=-']),
    # foto-normal: foto halaman utama di ukuran asli HP tanpa alur dan tanpa ukur waktu (cek tampilan cepat)
    ('foto-normal', None, False, ['--alur=']),
    # foto-kecil-besar: foto halaman utama di layar kecil + huruf 1,3 tanpa alur (cek tampilan cepat kasus terberat)
    ('foto-kecil-besar', '1.3', True, ['--alur=']),
    # foto-kecil: foto halaman utama di layar kecil huruf normal (jarak rapat layar pendek, Log Q-499)
    ('foto-kecil', None, True, ['--alur=']),
    # cek-bayar-hutang: hanya alur C (hutang baru) + D (lembar Bayar Hutang, difoto) di kasus terberat, kedua mode
    ('cek-bayar-hutang', '1.3', True, ['--alur=CD', '--halaman=-']),
]
# 360×640 dp di layar 1080 piksel: kerapatan 1080 / 360 × 160 = 480, tinggi 640 × 480 / 160 = 1920 piksel
SMALL_SIZE, SMALL_DENSITY = '1080x1920', '480'


def adb(*a):
    return subprocess.run([ADB, '-s', SERIAL, *a], capture_output=True, text=True, encoding='utf8', errors='replace',
                          creationflags=NOWIN, timeout=120).stdout.strip()


def read_original():
    """Pengaturan asli: ukuran huruf + apakah ukuran/kerapatan layar sudah diganti sebelumnya (dikembalikan apa adanya)."""
    size, density = adb('shell', 'wm', 'size'), adb('shell', 'wm', 'density')
    override_size = re.search(r'Override size: (\S+)', size)
    override_density = re.search(r'Override density: (\d+)', density)
    return {
        'font_scale': adb('shell', 'settings', 'get', 'system', 'font_scale'),
        'size': override_size.group(1) if override_size else None,
        'density': override_density.group(1) if override_density else None,
    }


def apply(font_scale, is_small, original):
    adb('shell', 'settings', 'put', 'system', 'font_scale', font_scale or original['font_scale'])
    if is_small:
        adb('shell', 'wm', 'size', SMALL_SIZE)
        adb('shell', 'wm', 'density', SMALL_DENSITY)
    else:
        restore_screen(original)
    time.sleep(3)


def restore_screen(original):
    adb('shell', 'wm', 'size', original['size'] or 'reset')
    adb('shell', 'wm', 'density', original['density'] or 'reset')


def restore_all(original):
    # "null" = belum pernah diatur: kembalikan ke bawaan 1.0
    scale = original['font_scale'] if original['font_scale'] not in ('', 'null') else '1.0'
    adb('shell', 'settings', 'put', 'system', 'font_scale', scale)
    restore_screen(original)


def main():
    if SERIAL not in subprocess.run([ADB, 'devices'], capture_output=True, text=True, creationflags=NOWIN).stdout:
        sys.exit('HP tidak tersambung (USB debugging mati atau kabel belum dipasang).')
    only = next((a.split('=', 1)[1].split(',') for a in sys.argv[1:] if a.startswith('--hanya=')), None)
    original = read_original()
    print(f'Pengaturan asli HP: {original}', flush=True)
    os.makedirs(PHOTO_DIR, exist_ok=True)
    summary = []
    try:
        for name, font_scale, is_small, extra in CONFIGS + [c for c in ON_REQUEST if only and c[0] in only]:
            if only and name not in only:
                continue
            start = time.time()
            print(f'\n=== {name} (huruf {font_scale or original["font_scale"]}, layar {"360×640 dp" if is_small else "asli"}) ===', flush=True)
            apply(font_scale, is_small, original)
            # Keluaran diteruskan baris demi baris (bisa dipantau selama berjalan)
            process = subprocess.Popen([sys.executable, '-X', 'utf8', '-u', os.path.join(HERE, 'hp-uji-alur.py'),
                                        f'--foto={PHOTO_DIR}', f'--tag={name}', *extra,
                                        # Pilihan dari baris perintah ditaruh paling akhir, jadi menggantikan isi tahapnya;
                                        # --data-uji-di-hp = memakai data uji yang sudah ada di HP (Log Q-509)
                                        *[a for a in sys.argv[1:] if a.startswith(('--halaman=', '--alur=')) or a == '--data-uji-di-hp']],
                                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf8',
                                       errors='replace', creationflags=NOWIN)
            tail = []
            for line in process.stdout:
                print(f'[{name}] {line.rstrip()}', flush=True)
                if 'lolos,' in line:
                    tail.append(line.strip())
            process.wait()
            summary.append(f'{name}: {tail[-1] if tail else "tidak selesai (lihat log)"} ({(time.time() - start) / 60:.0f} menit)')
            # Persiapan gagal dan keadaan data sempat tidak pasti (hp-uji-alur.py EXIT_DATA_UNSURE, temuan 04/12/2026):
            # konfigurasi berikutnya tidak dijalankan, karena bisa memakai cadangan berisi data asli sebagai data uji
            if process.returncode == 3:
                summary.append('BERHENTI: persiapan data uji gagal; konfigurasi berikutnya tidak dijalankan (lihat log).')
                break
            # Kembali ke pengaturan asli setelah setiap konfigurasi (bila langkah berikutnya gagal, HP sudah normal)
            restore_all(original)
    finally:
        restore_all(original)
        now = read_original()
        print(f'\nPengaturan HP sesudah uji: {now} (asli: {original})', flush=True)
        print('\n'.join(['', 'RINGKASAN UJI MALAM'] + summary), flush=True)


if __name__ == '__main__':
    main()

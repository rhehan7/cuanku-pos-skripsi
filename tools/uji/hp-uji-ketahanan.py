# Uji ketahanan di HP (pemilik 01/12/2026, Log Q-439): aplikasi dipakai terus-menerus seperti seharian di toko, lalu dipantau
# apakah memorinya terus naik, halamannya makin lambat, atau aplikasinya crash. Tanpa menyimpan transaksi (data uji tidak
# berubah) dan tanpa mengubah pengaturan HP.
#
# Satu putaran: buka setiap menu dari Dashboard (Catat Transaksi + cari, Kelola Produk + gulir, Riwayat + gulir, Pesanan,
# Rencana Belanja, Hutang, Laporan, Loyalitas, Backup, Pengaturan), lalu kembali. Setiap `--catat` putaran dicatat:
#   - memori aplikasi (PSS total, `dumpsys meminfo`, MB);
#   - jeda buka halaman pembanding (Kelola Produk) dari `dumpsys gfxinfo framestats`;
#   - crash (`logcat -b crash`) dan proses aplikasi masih hidup (pid sama).
# Setiap ketukan didahului pemeriksaan aplikasi depan: bila yang tampil bukan aplikasi uji, uji berhenti tanpa mengetuk.
#
# Pakai: python -X utf8 tools/uji/hp-uji-ketahanan.py <paket> [--menit=40] [--catat=5]
#   Koordinat untuk HP pemilik (Redmi 9T, 1080×2340, tampilan Modern, Dashboard dengan data uji); sesuaikan bila berbeda.
import subprocess, sys, time

ADB = 'adb'
NOWIN = 0x08000000
pkg = sys.argv[1]
minutes = next((float(a.split('=')[1]) for a in sys.argv[2:] if a.startswith('--menit=')), 40)
every = next((int(a.split('=')[1]) for a in sys.argv[2:] if a.startswith('--catat=')), 5)

# Langkah satu menu: (nama, aksi…). Aksi: ('tap', x, y) | ('swipe', x1, y1, x2, y2, ms) | ('ketik', teks) | ('tunggu', detik)
TOP = [('swipe', 540, 600, 540, 2000, 200), ('tunggu', 0.8)]
MENUS = [
    ('Catat', [('tap', 281, 1158), ('tunggu', 2), ('tap', 538, 351), ('tunggu', 1), ('ketik', 'kopi'), ('tunggu', 1.5)], 2),
    ('Kelola', [('tap', 281, 1580), ('tunggu', 2)] + [('swipe', 540, 1500, 540, 400, 150), ('tunggu', 0.35)] * 15, 1),
    ('Riwayat', [('tap', 772, 745), ('tunggu', 2)] + [('swipe', 540, 1500, 540, 400, 150), ('tunggu', 0.35)] * 8, 1),
    ('Pesanan', [('tap', 796, 1158), ('tunggu', 2)], 1),
    ('Rencana', [('tap', 796, 1580), ('tunggu', 2)], 1),
    ('Hutang', [('tap', 281, 2012), ('tunggu', 2)], 1),
    ('Laporan', [('tap', 796, 2012), ('tunggu', 2.5)], 1),
    ('Loyalitas', [('swipe', 540, 1800, 540, 700, 300), ('tunggu', 1), ('tap', 281, 1872), ('tunggu', 2)], 1),
    ('Backup', [('swipe', 540, 1800, 540, 700, 300), ('tunggu', 1), ('tap', 796, 1872), ('tunggu', 2)], 1),
    ('Pengaturan', [('tap', 1006, 193), ('tunggu', 2)], 1),
]


class Stop(Exception):
    pass


def adb(*a):
    return subprocess.run([ADB, '-s', 'NOMOR_SERI_HP', *a], capture_output=True, text=True, creationflags=NOWIN).stdout


def guard():
    focus = next((line for line in adb('shell', 'dumpsys', 'window').splitlines() if 'mCurrentFocus' in line), '')
    if f'{pkg}/' not in focus:
        raise Stop(f'yang tampil bukan aplikasi uji: {focus.strip()}')


def act(step):
    kind = step[0]
    if kind == 'tunggu':
        time.sleep(step[1])
        return
    guard()
    if kind == 'tap':
        adb('shell', 'input', 'tap', str(step[1]), str(step[2]))
    elif kind == 'swipe':
        adb('shell', 'input', 'swipe', *map(str, step[1:]))
    elif kind == 'ketik':
        for ch in step[1]:
            adb('shell', 'input', 'text', ch)
            time.sleep(0.3)


def back(times):
    for _ in range(times):
        guard()
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
        time.sleep(1.2)


def memory_mb():
    for line in adb('shell', 'dumpsys', 'meminfo', pkg).splitlines():
        if line.strip().startswith('TOTAL PSS:') or line.strip().startswith('TOTAL:'):
            return round(int(line.split()[2 if 'PSS' in line else 1]) / 1024, 1)
    return None


def pid():
    return adb('shell', 'pidof', pkg).strip()


def open_delay_kelola():
    """Jeda buka Kelola Produk: rangkaian animasi pertama yang didahului jeda > 50 ms (lihat hp-ukur-buka.py)."""
    adb('shell', 'dumpsys', 'gfxinfo', pkg, 'reset')
    act(('tap', 281, 1580))
    time.sleep(2.5)
    rows, header, inside = [], None, False
    for line in adb('shell', 'dumpsys', 'gfxinfo', pkg, 'framestats').splitlines():
        line = line.strip()
        if line == '---PROFILEDATA---':
            inside = not inside
            continue
        if not inside or not line:
            continue
        cols = line.rstrip(',').split(',')
        if cols[0] == 'Flags':
            header = cols
            continue
        row = dict(zip(header, map(int, cols)))
        if row['Flags'] in (0, 1):
            rows.append(row)
    rows.sort(key=lambda r: r['IntendedVsync'])
    back(1)
    touch = next((i for i, r in enumerate(rows) if r['InputEventId']), None)
    if touch is None:
        return None
    later = rows[touch + 1:]
    t0 = rows[touch]['IntendedVsync']
    for i in range(len(later)):
        run = later[i:i + 5]
        prev = later[i - 1]['IntendedVsync'] if i else t0
        if len(run) == 5 and (later[i]['IntendedVsync'] - prev) / 1e6 > 50 and all((b['IntendedVsync'] - a['IntendedVsync']) / 1e6 <= 34 for a, b in zip(run, run[1:])):
            return round((later[i]['IntendedVsync'] - t0) / 1e6)
    return round((later[0]['IntendedVsync'] - t0) / 1e6) if later else None


adb('shell', 'am', 'force-stop', pkg)
adb('logcat', '-b', 'crash', '-c')
adb('shell', 'monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(8)
first_pid = pid()
start = time.time()
print(f'mulai: pid {first_pid}, memori {memory_mb()} MB, buka Kelola {open_delay_kelola()} ms', flush=True)
cycle = 0
try:
    while time.time() - start < minutes * 60:
        cycle += 1
        for name, steps, depth in MENUS:
            for step in TOP + steps:
                act(step)
            back(depth)
        if cycle % every == 0:
            crash = adb('logcat', '-b', 'crash', '-d').strip()
            now_pid = pid()
            print(f'putaran {cycle} ({(time.time() - start) / 60:.0f} menit): memori {memory_mb()} MB, buka Kelola {open_delay_kelola()} ms, '
                  f'proses {"sama" if now_pid == first_pid else "BERGANTI " + now_pid}, crash {"ADA" if crash else "tidak ada"}', flush=True)
            if crash:
                print(crash[:2000], flush=True)
                break
except Stop as stop:
    print(f'BERHENTI di putaran {cycle}: {stop}', flush=True)
print(f'selesai: {cycle} putaran dalam {(time.time() - start) / 60:.0f} menit', flush=True)

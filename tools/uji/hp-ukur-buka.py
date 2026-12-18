# Ukur kinerja halaman langsung di HP (build rilis UAT/pilot) lewat `dumpsys gfxinfo framestats` (pemilik 01/12/2026,
# Log Q-438, Q-439). Tanpa mengubah aplikasi dan tanpa mengubah pengaturan HP.
#
# Setiap skenario: aplikasi dibuka ulang dari awal (Dashboard), lalu aksi dijalankan berurutan, diulang beberapa kali.
# Yang diukur per aksi:
#   tap:x,y        jeda sentuh → frame berikutnya (membuka halaman: Android baru memulai animasi masuk setelah isi pertama
#                  halaman dibuat) + frame terlewat selama ±300 ms sesudahnya (animasi masuk)
#   ketik:teks     mengetik huruf demi huruf di kolom yang aktif: jeda tiap ketikan → frame hasilnya (rata-rata, terlama)
#   gulirjauh:n    menggulir n kali cepat ke bawah: % frame patah (janky), jarak frame terlama, foto layar terakhir
#   gulirterus:n   n gesekan bersambung tanpa jeda (layar selalu bergerak)
#   swipe:x1,y1,x2,y2 | tunggu:ms | kembali | tautan:cuankupos://… | foto:nama   (tanpa diukur)
# Selesai satu putaran: tombol Kembali HP ditekan sampai kembali ke Dashboard (jumlahnya = banyak `tap` yang membuka halaman,
# bisa diatur dengan `kembali`).
#
# Pakai: python -X utf8 tools/uji/hp-ukur-buka.py <paket> <label> [--ulang=n] [--foto=folder] <skenario> [<skenario> …]
#   skenario = nama=aksi;aksi;…   contoh:  Riwayat-cari=tap:772,745;tap:540,300;ketik:Budi
import os, subprocess, sys, time

ADB = 'adb'
NOWIN = 0x08000000  # tanpa jendela terminal berkedip
ANIMATION_MS = 300

# Bawaan bila berkas ini dipakai sebagai pustaka oleh skrip lain (hp-uji-alur.py --ukur, Log Q-204); diisi dari argumen
# saat dijalankan langsung
pkg, label = 'id.cuanku.pos.uat', ''
rounds, photo_dir = 3, None
scenarios = []


# HP lewat kabel USB: bila debugging nirkabel juga tersambung, HP yang sama tampil dua kali dan adb tanpa nomor seri menolak
SERIAL = 'NOMOR_SERI_HP'


def adb(*a):
    return subprocess.run([ADB, '-s', SERIAL, *a], capture_output=True, text=True, creationflags=NOWIN).stdout


class NotCuanku(Exception):
    pass


def guard():
    """Ketukan/ketikan hanya boleh mengenai aplikasi yang diuji. Notifikasi aplikasi lain (mis. WhatsApp) atau aplikasi yang
    tertutup bisa membuat ketukan mengenai aplikasi lain (kejadian 01/12/2026): bila yang tampil bukan paket ini, uji
    berhenti tanpa menyentuh apa pun."""
    focus = next((line for line in adb('shell', 'dumpsys', 'window').splitlines() if 'mCurrentFocus' in line), '')
    if f'{pkg}/' not in focus:
        raise NotCuanku(f'Yang tampil bukan {pkg} ({focus.strip()}); uji dihentikan tanpa mengetuk.')


def frames():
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
    return sorted(rows, key=lambda r: r['IntendedVsync'])


def reset():
    adb('shell', 'dumpsys', 'gfxinfo', pkg, 'reset')


def janky():
    for line in adb('shell', 'dumpsys', 'gfxinfo', pkg).splitlines():
        if line.strip().startswith('Janky frames:'):
            return line.split('(')[-1].rstrip(')').strip()
    return '?'


def after_input(rows, index, is_navigation=False):
    """Jeda frame sentuh/ketik → frame hasilnya (ms) dan frame terlewat ±300 ms sesudahnya.

    Membuka halaman (`is_navigation`): sesudah sentuhan, efek tekan tombol bisa beranimasi beberapa frame dulu (tanpa jeda),
    lalu layar diam selama aplikasi membuat halaman baru, baru transisi mulai. Awal transisi = rangkaian ≥5 frame beruntun
    yang didahului jeda > 50 ms, dalam 1,5 detik sesudah sentuhan; tanpa itu = rangkaian pertama (halaman langsung siap).
    """
    later = rows[index + 1:]
    if not later:
        return None, 0
    start_index = 0
    if is_navigation:
        touch_at = rows[index]['IntendedVsync']
        prev_at = lambda i: later[i - 1]['IntendedVsync'] if i else touch_at
        runs = [
            i for i in range(len(later))
            if (later[i]['IntendedVsync'] - touch_at) / 1e6 <= 1500
            and len(later[i:i + 5]) == 5
            and all((b['IntendedVsync'] - a['IntendedVsync']) / 1e6 <= 34 for a, b in zip(later[i:i + 5], later[i + 1:i + 5]))
        ]
        # Rangkaian animasi yang didahului jeda > 50 ms (aplikasi sedang membuat halaman); tanpa itu = rangkaian pertama
        after_pause = [i for i in runs if (later[i]['IntendedVsync'] - prev_at(i)) / 1e6 > 50]
        start_index = after_pause[0] if after_pause else (runs[0] if runs else 0)
    delay = (later[start_index]['IntendedVsync'] - rows[index]['IntendedVsync']) / 1e6
    start = later[start_index]['IntendedVsync']
    window = [r for r in later[start_index:] if (r['IntendedVsync'] - start) / 1e6 <= ANIMATION_MS]
    gaps = [(b['IntendedVsync'] - a['IntendedVsync']) / 1e6 for a, b in zip(window, window[1:])]
    return delay, sum(round(g / 16.67) - 1 for g in gaps if g > 25)


def run(actions, photo_name):
    out, opened = [], 0
    for action in actions:
        kind, _, value = action.partition(':')
        if kind == 'tap':
            guard()
            reset()
            adb('shell', 'input', 'tap', *value.split(','))
            time.sleep(3)
            rows = frames()
            touch = next((i for i, r in enumerate(rows) if r['InputEventId']), None)
            delay, dropped = after_input(rows, touch, True) if touch is not None else (None, 0)
            out.append(f'buka {delay:.0f} ms/{dropped} terlewat' if delay is not None else 'buka —')
            # Hanya ketukan pertama yang membuka halaman dari Dashboard; berikutnya (kolom cari, tab) di dalam halaman itu
            opened = max(opened, 1)
        elif kind == 'ketik':
            guard()
            reset()
            for ch in value:
                adb('shell', 'input', 'text', ch.replace(' ', '%s'))
                time.sleep(0.6)
            time.sleep(1)
            rows = frames()
            delays = [after_input(rows, i)[0] for i, r in enumerate(rows) if r['InputEventId']]
            delays = [d for d in delays if d is not None]
            out.append(f'ketik "{value}": rata-rata {sum(delays) / len(delays):.0f} ms, terlama {max(delays):.0f} ms' if delays else f'ketik "{value}": —')
        elif kind == 'gulirjauh':
            guard()
            reset()
            for _ in range(int(value)):
                adb('shell', 'input', 'swipe', '540', '1500', '540', '400', '150')
                time.sleep(0.35)
            time.sleep(1)
            rows = frames()
            # Frame yang benar-benar terlewat (layar menampilkan frame lama lagi): jarak antar frame > 1 vsync KARENA aplikasi
            # masih mengerjakan frame sebelumnya. Jarak saat layar diam (gulir berhenti, mis. sudah di ujung daftar, menunggu
            # gesekan berikutnya) bukan frame terlewat: frame sebelumnya sudah lama selesai. Dulu jarak diam ikut terhitung
            # sehingga daftar yang sudah sampai ujung tampak "patah" 15–28% (temuan jejak atrace 01/12/2026: Kelola hanya 1
            # frame > 50 ms dari 5.230). Bagian jarak yang dihitung = sampai frame sebelumnya selesai (+1 vsync).
            missed, longest, count = 0, 0.0, 1
            for a, b in zip(rows, rows[1:]):
                gap = (b['IntendedVsync'] - a['IntendedVsync']) / 1e6
                if gap >= 500:
                    continue
                count += 1
                work = (a['FrameCompleted'] - a['IntendedVsync']) / 1e6
                busy_gap = min(gap, work + 16.67)
                if busy_gap > 25:
                    missed += round(busy_gap / 16.67) - 1
                    longest = max(longest, busy_gap)
            out.append(f'gulir {value}×: {count} frame, terlewat {missed} ({missed / max(count + missed, 1) * 100:.0f}%), macet terlama {longest:.0f} ms (janky Android {janky()})')
            if photo_dir:
                with open(os.path.join(photo_dir, f'{photo_name}.png'), 'wb') as f:
                    f.write(subprocess.run([ADB, '-s', SERIAL, 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
        elif kind == 'gulirterus':
            # Gesekan bersambung TANPA jeda (layar selalu bergerak, seperti user yang menggulir terus): setiap jarak antar
            # frame > 1 vsync dihitung terlewat apa adanya, tanpa memisahkan jarak diam (pertanyaan pemilik 01/12/2026)
            guard()
            reset()
            for _ in range(int(value)):
                adb('shell', 'input', 'swipe', '540', '1500', '540', '400', '150')
            rows = frames()
            gaps = [(b['IntendedVsync'] - a['IntendedVsync']) / 1e6 for a, b in zip(rows, rows[1:])]
            missed = sum(round(g / 16.67) - 1 for g in gaps if g > 25)
            out.append(f'gulir terus {value}×: {len(rows)} frame, terlewat {missed} ({missed / max(len(rows) + missed, 1) * 100:.0f}%), jarak terlama {max(gaps, default=0):.0f} ms')
        elif kind == 'foto':
            # Foto layar saat ini (bukti sampai mana daftar digulir), ke folder --foto atau folder sementara
            folder = photo_dir or os.environ.get('TEMP', '.')
            with open(os.path.join(folder, f'{photo_name}-{value or "layar"}.png'), 'wb') as f:
                f.write(subprocess.run([ADB, '-s', SERIAL, 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
        elif kind == 'swipe':
            guard()
            adb('shell', 'input', 'swipe', *value.split(','), '300')
            time.sleep(1.2)
        elif kind == 'tautan':
            # Membuka halaman lewat tautan aplikasi (mis. Riwayat dengan periode tertentu), tanpa diukur
            guard()
            adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', f"'{value}'", pkg)  # tanda kutip: & di alamat jangan dibaca shell HP
            time.sleep(4)
            opened += 1
        elif kind == 'tunggu':
            time.sleep(int(value) / 1000)
        elif kind == 'kembali':
            guard()
            adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
            time.sleep(1.5)
            opened = max(0, opened - 1)
    # Kembali ke Dashboard; bila tadi mengetik, satu tekan tambahan untuk menutup keyboard dulu. Tidak boleh lebih: tekan
    # Kembali di Dashboard memunculkan pesan "tekan sekali lagi untuk keluar" yang ikut terukur di putaran berikutnya
    typed = any(a.startswith('ketik:') for a in actions)
    for _ in range(opened + (1 if typed else 0)):
        guard()
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
        time.sleep(1.5)
    return ' · '.join(out)


def restart():
    adb('shell', 'am', 'force-stop', pkg)
    out = adb('shell', 'am', 'start', '-W', '-n', f'{pkg}/id.cuanku.pos.MainActivity')
    time.sleep(7)
    return next((line.split(':')[1].strip() for line in out.splitlines() if line.startswith('TotalTime')), '?')


if __name__ == '__main__':
    args = sys.argv[1:]
    pkg, label = args[0], args[1]
    for arg in args[2:]:
        if arg.startswith('--ulang='):
            rounds = int(arg.split('=', 1)[1])
        elif arg.startswith('--foto='):
            photo_dir = arg.split('=', 1)[1]
            os.makedirs(photo_dir, exist_ok=True)
        else:
            name, _, actions = arg.partition('=')
            scenarios.append((name, actions.split(';')))
    print(f'{label} buka aplikasi: {restart()} ms sampai frame pertama Android', flush=True)
    try:
        for name, actions in scenarios:
            restart()
            for r in range(rounds):
                print(f'{label} {name} #{r + 1}: {run(actions, f"{label}-{name}-{r + 1}")}', flush=True)
    except NotCuanku as stop:
        print('BERHENTI:', stop, flush=True)

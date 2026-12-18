# Gulir jauh sampai ujung daftar di HP (pemilik 01/12/2026, Log Q-439: "jangan lupa untuk pengujian 'gulir jauh sampai
# ujung'!"). Gesekan bersambung tanpa jeda dan TANPA `dumpsys gfxinfo` (alat ukur frame itu memicu bug grafis Android 12
# "Impossible totalDuration" bila dipanggil terus-menerus). Setiap --catat gesekan dicatat: jumlah tampilan Android,
# memori (PSS dan native), ANR ("aplikasi tidak merespons") dan crash baru. Berhenti di ujung daftar (layar tidak berubah
# lagi), saat ANR/crash, atau bila yang tampil bukan aplikasi uji (tanpa mengetuk apa pun). Foto layar akhir disimpan.
#
# Pakai: python -X utf8 tools/uji/hp-gulir-ujung.py <paket> --tautan=cuankupos://… [--maks=800] [--catat=50] [--foto=file.png]
import hashlib, os, subprocess, sys, tempfile, time

ADB = 'adb'
NOWIN = 0x08000000
pkg = sys.argv[1]
opt = {a.split('=', 1)[0][2:]: a.split('=', 1)[1] for a in sys.argv[2:] if a.startswith('--') and '=' in a}
limit, every = int(opt.get('maks', 800)), int(opt.get('catat', 50))
photo = opt.get('foto', os.path.join(tempfile.gettempdir(), 'cuanku-gulir-ujung.png'))


def adb(*a):
    return subprocess.run([ADB, '-s', 'NOMOR_SERI_HP', *a], capture_output=True, text=True, encoding='utf8', errors='replace', creationflags=NOWIN).stdout


def is_foreground():
    focus = next((line for line in adb('shell', 'dumpsys', 'window').splitlines() if 'mCurrentFocus' in line), '')
    return f'{pkg}/' in focus


def memory():
    views = pss = native = None
    for line in adb('shell', 'dumpsys', 'meminfo', pkg).splitlines():
        parts = line.split()
        if line.strip().startswith('Views:'):
            views = int(parts[1])
        elif line.strip().startswith('TOTAL PSS:'):
            pss = round(int(parts[2]) / 1024)
        elif line.strip().startswith('Native Heap:'):
            native = round(int(parts[2]) / 1024)
    return f'tampilan {views}, memori {pss} MB (native {native} MB)'


def anr_count():
    return sum(1 for line in adb('logcat', '-d', '-b', 'events').splitlines() if 'am_anr' in line and pkg in line)


def screen_hash():
    return hashlib.md5(subprocess.run([ADB, '-s', 'NOMOR_SERI_HP', 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout).hexdigest()


adb('logcat', '-b', 'crash', '-c')
adb('shell', 'am', 'force-stop', pkg)
adb('shell', 'monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(8)
adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', f"'{opt['tautan']}'", pkg)
time.sleep(4)
anr_before = anr_count()
start = time.time()
print(f'0 gesekan: {memory()}', flush=True)
done, last_hash, reason = 0, None, f'batas {limit} gesekan'
# Satu rangkaian = BURST gesekan beruntun tanpa jeda (pemilik 02/12/2026: uji tanpa henti tetap dipakai; dulu tiap 5 gesekan
# berhenti 1–2 detik untuk memeriksa ANR). Pemeriksaan aplikasi depan, ANR, crash, dan ujung daftar di antara rangkaian.
# Gesekan yang jatuh ke aplikasi lain di tengah rangkaian ditolak Android sendiri (INJECT_EVENTS), jadi tetap aman.
BURST = 20
while done < limit:
    if not is_foreground():
        reason = 'yang tampil bukan aplikasi uji (berhenti tanpa mengetuk)'
        break
    for _ in range(BURST):
        adb('shell', 'input', 'swipe', '540', '1500', '540', '400', '150')
    done += BURST
    if anr_count() > anr_before:
        reason = 'ANR (aplikasi tidak merespons)'
        break
    if adb('logcat', '-b', 'crash', '-d').strip():
        reason = 'CRASH'
        break
    if done % every == 0:
        print(f'{done} gesekan ({(time.time() - start) / 60:.1f} menit): {memory()}', flush=True)
    # Ujung daftar diperiksa setiap rangkaian (dulu tiap 50 gesekan: sampai ±100 gesekan sia-sia di ujung, temuan pemilik):
    # layar sama persis dengan akhir rangkaian sebelumnya walau sudah digesek BURST kali
    now_hash = screen_hash()
    if now_hash == last_hash:
        reason = 'ujung daftar (layar tidak berubah lagi)'
        break
    last_hash = now_hash
time.sleep(1)
with open(photo, 'wb') as f:
    f.write(subprocess.run([ADB, '-s', 'NOMOR_SERI_HP', 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
print(f'BERHENTI: {reason}. {done} gesekan dalam {(time.time() - start) / 60:.1f} menit; {memory()}; foto: {photo}', flush=True)
crash = adb('logcat', '-b', 'crash', '-d').strip()
if crash:
    print(crash[:1500])

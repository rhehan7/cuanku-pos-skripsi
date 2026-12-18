# Rekam jejak (atrace) di HP saat menggulir, lalu tampilkan frame thread utama yang macet dan isinya (Log Q-439). Dipakai
# untuk mencari PENYEBAB frame terlewat yang ditemukan hp-ukur-buka.py (mis. pemasangan ribuan tampilan sekaligus), tanpa
# mengubah aplikasi dan pengaturan HP. Setiap gesekan didahului pemeriksaan aplikasi depan (berhenti bila bukan aplikasi uji).
#
# Pakai: python -X utf8 tools/uji/hp-jejak.py <paket> [--tautan=cuankupos://…] [--tap=x,y] [--gulir=40] [--batas=50]
#   --tautan / --tap : cara membuka halaman dari Dashboard (salah satu); --gulir : banyak gesekan; --batas : ms frame macet;
#   --pemanasan=n : n gesekan tanpa direkam lebih dulu
import collections, os, re, subprocess, sys, tempfile, time

ADB = 'adb'
NOWIN = 0x08000000
pkg = sys.argv[1]
opt = {a.split('=', 1)[0][2:]: a.split('=', 1)[1] for a in sys.argv[2:] if a.startswith('--') and '=' in a}
swipes, limit_ms = int(opt.get('gulir', 40)), float(opt.get('batas', 50))
# --pemanasan=n : n gesekan dulu tanpa direkam (untuk masalah yang baru muncul setelah gulir sangat jauh)
warmup = int(opt.get('pemanasan', 0))
CATEGORIES = ['gfx', 'view', 'dalvik', 'sched', 'am', 'input', 'res']


def adb(*a, **kw):
    return subprocess.run([ADB, '-s', 'NOMOR_SERI_HP', *a], capture_output=True, text=True, encoding='utf8', errors='replace', creationflags=NOWIN, **kw).stdout


def is_foreground():
    focus = next((line for line in adb('shell', 'dumpsys', 'window').splitlines() if 'mCurrentFocus' in line), '')
    return f'{pkg}/' in focus


adb('shell', 'am', 'force-stop', pkg)
adb('shell', 'monkey', '-p', pkg, '-c', 'android.intent.category.LAUNCHER', '1')
time.sleep(8)
if 'tautan' in opt:
    adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', f"'{opt['tautan']}'", pkg)
elif 'tap' in opt and is_foreground():
    adb('shell', 'input', 'tap', *opt['tap'].split(','))
time.sleep(4)
if not is_foreground():
    sys.exit('Yang tampil bukan aplikasi uji; berhenti tanpa menggesek.')

for _ in range(warmup):
    if not is_foreground():
        sys.exit('Yang tampil bukan aplikasi uji saat pemanasan; berhenti.')
    adb('shell', 'input', 'swipe', '540', '1500', '540', '400', '150')
adb('shell', 'atrace', '--async_start', '-c', '-b', '32768', '-a', pkg, *CATEGORIES)
for _ in range(swipes):
    if not is_foreground():
        print('Berhenti: yang tampil bukan aplikasi uji.')
        break
    adb('shell', 'input', 'swipe', '540', '1500', '540', '400', '150')
    time.sleep(float(opt.get('jeda', 0.35)))
time.sleep(1)
trace = os.path.join(tempfile.gettempdir(), 'cuanku-jejak.trace')
with open(trace, 'w', encoding='utf8') as f:
    f.write(adb('shell', 'atrace', '--async_dump', '-a', pkg, *CATEGORIES))
adb('shell', 'atrace', '--async_stop')
main_tid = adb('shell', 'pidof', pkg).strip()

# Irisan B/E dari tracing_mark_write per thread → (mulai, lama, nama, kedalaman)
LINE = re.compile(r'^\s*(.+?)-(\d+)\s+(?:\(\s*(?:\d+|-+)\)\s+)?\[\d+\]\s+\S+\s+([\d.]+): tracing_mark_write: ([BE])\|?(\d*)\|?(.*)$')
stacks, slices = collections.defaultdict(list), []
for line in open(trace, encoding='utf8', errors='replace'):
    m = LINE.match(line) if 'tracing_mark_write' in line else None
    if not m:
        continue
    _, tid, ts, phase, _, name = m.groups()
    if tid != main_tid:
        continue
    if phase == 'B':
        stacks[tid].append((float(ts), name))
    elif stacks[tid]:
        start, begun = stacks[tid].pop()
        slices.append((start, float(ts) - start, begun, len(stacks[tid])))
inputs = sorted(s[0] for s in slices if s[2].startswith('deliverInputEvent'))
t0 = inputs[0] if inputs else 0
frames = sorted((s for s in slices if s[2].startswith('Choreographer#doFrame') and s[3] == 0), key=lambda s: s[0])
slow = [f for f in frames if f[1] * 1000 > limit_ms]
print(f'{len(frames)} frame thread utama, {len(slow)} lebih dari {limit_ms:.0f} ms (total {sum(f[1] for f in slow) * 1000:.0f} ms)')
for f in slow:
    inside = collections.Counter()
    for s in slices:
        if f[0] <= s[0] < f[0] + f[1] and s[3] in (2, 3) and s[1] > 0.005:
            inside[re.sub(r'\d+', '#', s[2][:60])] += s[1] * 1000
    print(f'  {f[0] - t0:6.2f} s  {f[1] * 1000:5.0f} ms  ' + '; '.join(f'{n} {v:.0f}' for n, v in inside.most_common(3)))
created = collections.Counter(re.sub(r'.*createViewUnsafe\((\w+)\).*', r'\1', s[2]) for s in slices if 'createViewUnsafe' in s[2])
print('tampilan Android dibuat selama gulir:', dict(created.most_common(6)))

# Uji alur inti di HP sungguhan (pemilik 03/12/2026, Log Q-458). Uji alur web (uji.mjs) memeriksa logika dan alur dengan
# cepat, tetapi tidak bisa menangkap yang khas Android: sentuhan dan fokus kolom teks, tombol Kembali HP, keypad, dialog,
# dan aplikasi hasil build (APK) itu sendiri. Skrip ini mengetuk aplikasi asli lewat USB (adb + uiautomator) memakai label
# aksesibilitas yang sama dengan uji web, jadi tidak bergantung koordinat layar.
#
# Data HP pemilik tetap aman: semua alur dijalankan di antara dua kali Pulihkan.
#   1. Awal: salah satu "cadangan di HP ini" dipulihkan. Aplikasi otomatis membuat "Cadangan pengaman" berisi data HP saat
#      itu (data asli pemilik) sebelum memulihkan.
#   2. Alur-alur uji menambah transaksi, pelanggan, dan mengubah stok/pengaturan pada data cadangan itu.
#   3. Akhir: Cadangan pengaman dari langkah 1 dipulihkan → data dan pengaturan HP kembali persis seperti sebelum uji.
#   Langkah 3 SELALU dijalankan bila langkah 1 berhasil, juga saat ada alur yang gagal. Bila belum ada cadangan di HP ini,
#   uji tidak dijalankan sama sekali (tidak ada yang diubah).
#
# Alur yang diuji (setiap ketukan didahului pemeriksaan aplikasi depan; berhenti tanpa mengetuk bila bukan aplikasi uji):
#   A. Backup: [Buat Cadangan] → lembar "Simpan cadangan ke" → tombol Kembali HP menutup lembar, tetap di halaman Backup
#   B. Catat Transaksi Tunai: produk → Isi Jumlah → keranjang → Uang Pas → tersimpan (nomor TRX)
#   C. Catat Transaksi Hutang + pelanggan baru diketik dengan keyboard → tersimpan Belum lunas
#   D. Hutang: pelanggan itu → Terima Pembayaran → Bayar penuh → lunas, hilang dari daftar Hutang
#   E. Sesuaikan Stok: Kembali HP menutup keypad dulu (tetap di halaman); Kurang 1, Koreksi Stok → tersimpan
#   F. Pengaturan Toko: kolom teks tetap aktif setelah diketuk (kelas bug Q-456), ketikan tersimpan setelah ketuk di luar
#   G. Tambah Produk lengkap: kolom teks, keypad, kategori baru lewat dialog berkolom teks, Barcode → produk bisa dicari
#   H. Batalkan Transaksi (dari alur B) lewat Riwayat → Detail: dialog dengan alasan yang diketik
#   I. Sapuan keyboard: setiap kolom teks di halaman-halaman berkolom teks diketuk → harus aktif dan terlihat di atas
#      keyboard (kelas bug Q-459). Elemen yang tertutup keyboard selalu dilaporkan GAGAL, tidak diketuk diam-diam.
#   Alur B–I dijalankan di mode tampilan sekarang, lalu (bawaan) diulang di mode satunya. Di akhir: crash (logcat) diperiksa.
#
# Pakai (USB debugging aktif, HP tidak terkunci, Cuanku tidak sedang dipakai):
#   python -X utf8 tools/uji/hp-uji-alur.py [paket] [--satu-mode]
#   paket bawaan id.cuanku.pos.uat. Bila gagal: tangkapan layar + isi layar disimpan di folder sementara (dicetak di akhir).
import os
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import time

ADB = 'adb'
SERIAL = 'NOMOR_SERI_HP'
NOWIN = 0x08000000
args = [a for a in sys.argv[1:] if not a.startswith('--')]
PKG = args[0] if args else 'id.cuanku.pos.uat'
IS_ONE_MODE = '--satu-mode' in sys.argv
# Pilihan uji malam (Log Q-204, Q-464): --alur=BCDEFGHI (alur yang dijalankan; bawaan semua, kosong = tanpa alur),
# --ukur (waktu buka halaman), --foto=folder (foto halaman utama), --tag=nama (awalan nama foto, misalnya konfigurasi)
OPTIONS = {a.split('=', 1)[0][2:]: (a.split('=', 1)[1] if '=' in a else '') for a in sys.argv[1:] if a.startswith('--')}
FLOWS = OPTIONS.get('alur', 'ABCDEFGHI').upper()
# --halaman=Keranjang,pembayaran: ukur/foto hanya halaman itu (mengulang yang gagal tanpa mengulang semuanya)
ONLY_PAGES = [name.strip().lower() for name in OPTIONS['halaman'].split(',')] if OPTIONS.get('halaman') else None


def is_chosen(page):
    return ONLY_PAGES is None or page.lower() in ONLY_PAGES
FAIL_DIR = os.path.join(tempfile.gettempdir(), 'cuanku-hp-alur')
# Nama unik per putaran (jam-menit) supaya pelanggan uji tidak tertukar dengan data yang sudah ada
RUN_TAG = time.strftime('%H%M')
# Nama pelanggan uji berbeda per mode (nama kembar ditolak aplikasi): diisi alur C, dipakai alur D
test_customer = {'name': ''}
# Nomor transaksi tunai terakhir dari alur B, dibatalkan di alur H
last_sale = {'number': ''}


def _screen_size():
    """Ukuran layar yang sedang berlaku (piksel): ukuran pengganti (`wm size` saat uji layar kecil) bila ada."""
    out = subprocess.run([ADB, '-s', SERIAL, 'shell', 'wm', 'size'], capture_output=True, text=True, creationflags=NOWIN).stdout
    sizes = re.findall(r'(\d+)x(\d+)', out)
    width, height = map(int, sizes[-1]) if sizes else (1080, 2340)
    return width, height


SCREEN_W, SCREEN_H = _screen_size()


def _screen_density():
    """Kerapatan layar yang sedang berlaku (`wm density`; kerapatan pengganti saat uji layar kecil)."""
    out = subprocess.run([ADB, '-s', SERIAL, 'shell', 'wm', 'density'], capture_output=True, text=True, creationflags=NOWIN).stdout
    values = re.findall(r'(\d+)', out)
    return int(values[-1]) if values else 440


# Piksel per dp (dp = satuan ukuran aplikasi)
PX_PER_DP = _screen_density() / 160


def y_at(fraction):
    """Titik tegak sebagai bagian dari tinggi layar (angka-angka gesekan dulu tetap untuk HP pemilik 1080×2340)."""
    return int(SCREEN_H * fraction)


MID_X = str(SCREEN_W // 2)


class Failed(Exception):
    pass


class NotForeground(Exception):
    pass


def adb(*a, timeout=60):
    return subprocess.run([ADB, '-s', SERIAL, *a], capture_output=True, text=True, encoding='utf8', errors='replace',
                          creationflags=NOWIN, timeout=timeout).stdout


def is_foreground():
    focus = next((line for line in adb('shell', 'dumpsys', 'window').splitlines() if 'mCurrentFocus' in line), '')
    return f'{PKG}/' in focus


def guard():
    if not is_foreground():
        raise NotForeground('yang tampil bukan aplikasi uji (HP terkunci, aplikasi lain, atau Cuanku tertutup)')


def screen():
    """Semua elemen yang tampil: teks, label aksesibilitas, kelas, titik tengah, sedang fokus atau tidak."""
    # uiautomator kadang gagal saat animasi masih berjalan ("could not get idle state"), jadi dicoba ulang
    for _ in range(4):
        xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
        if '<hierarchy' in xml:
            break
        time.sleep(0.7)
    nodes = []
    # Dibaca berjenjang supaya setiap elemen tahu "jendela" area gulir terdekatnya: isi ScrollView yang tergulir ke balik
    # header atau panel tetap di bawah (mis. panel printer Detail Transaksi pada huruf 1,3) tetap dilaporkan uiautomator,
    # padahal ketukannya mengenai header/panel itu (temuan uji malam 04/12/2026)
    def bounds_of(element):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', element.get('bounds', '[0,0][0,0]')))
        return x1, y1, x2, y2

    def walk(element, viewport):
        for child in element:
            if child.tag != 'node':
                continue
            x1, y1, x2, y2 = bounds_of(child)
            nodes.append({
                # Penyambung kata U+2060 (dipakai aplikasi supaya "TRX-…" tidak patah) dibuang supaya mudah dicocokkan
                'text': child.get('text', '').replace('\u2060', ''),
                'desc': child.get('content-desc', '').replace('\u2060', ''),
                'hint': child.get('hint', ''),
                'cls': child.get('class', ''),
                'focused': child.get('focused') == 'true',
                'xy': ((x1 + x2) // 2, (y1 + y2) // 2),
                'size': (x2 - x1, y2 - y1),
                'top': y1,
                'bottom': y2,
                'viewport': viewport,
                'index': len(nodes),
            })
            node = nodes[-1]
            walk(child, (x1, y1, x2, y2) if 'ScrollView' in child.get('class', '') else viewport)
            # Akhir cabang elemen ini: elemen sesudahnya bukan anaknya (dipakai `is_covered`)
            node['end'] = len(nodes)

    try:
        walk(ET.fromstring(xml[xml.index('<hierarchy'):xml.rindex('</hierarchy>') + len('</hierarchy>')]), None)
    except (ValueError, ET.ParseError):
        pass
    return nodes


def in_viewport(node):
    """Titik tengah elemen ada di bagian area gulirnya yang terlihat (elemen di luar area gulir selalu dianggap terlihat)."""
    if node.get('viewport') is None:
        return True
    x1, y1, x2, y2 = node['viewport']
    return x1 <= node['xy'][0] <= x2 and y1 <= node['xy'][1] <= y2


def is_covered(node, nodes):
    """Titik tengah elemen tertutup elemen lain yang digambar di atasnya: elemen di luar area gulir yang muncul sesudahnya
    (bukan anaknya), misalnya bilah "1 item · Total" dan tombol [Scan] yang melayang di atas daftar produk (temuan uji
    malam layar kecil 04/12/2026: kartu produk di balik bilah itu diketuk, yang tertekan bilahnya). Wadah setinggi hampir
    satu layar (mis. lapisan pesan yang tembus sentuhan) tidak dihitung."""
    x, y = node['xy']
    for other in nodes[node.get('end', len(nodes)):]:
        if other['viewport'] is not None or other['size'][0] <= 0 or other['size'][1] > SCREEN_H * 0.6:
            continue
        left = other['xy'][0] - other['size'][0] / 2
        if left <= x <= left + other['size'][0] and other['top'] <= y <= other['bottom']:
            return True
    return False


def scroll_band(nodes):
    """Titik mulai & akhir gesekan gulir DI DALAM area gulir utama (yang terbesar). Dulu tetap 73% → 38% tinggi layar; di
    layar pendek titik 73% jatuh di panel tetap bawah (mis. Detail Transaksi: status printer + [Bagikan] [Cetak]) sehingga
    halaman tidak tergulir dan [Batalkan] "tidak ketemu" (uji 05/12/2026, Modern 360×640)."""
    # Area gulir yang paling banyak berisi elemen bertulisan = isi halaman (bukan pembungkus selayar yang juga memuat
    # bilah tetap di bawah)
    counts = {}
    for n in nodes:
        if n.get('viewport') and (n['desc'] or n['text']):
            counts[n['viewport']] = counts.get(n['viewport'], 0) + 1
    if not counts:
        return y_at(0.73), y_at(0.38)
    area = max(counts, key=counts.get)
    top, bottom = area[1], area[3]
    height = bottom - top
    return int(top + height * 0.85), int(top + height * 0.30)


def matches(node, label, exact):
    """`label` boleh tuple berisi beberapa bunyi yang setara (misalnya istilah Klasik dan Modern, lihat `either`)."""
    labels = label if isinstance(label, tuple) else (label,)
    values = (node['desc'], node['text'], node['hint'])
    return any(v in labels for v in values) if exact else any(v.startswith(labels) for v in values if v)


# Istilah cadangan per mode (Log Q-470): Klasik "cadangan", Modern "backup" (salinan aturan app/src/domain/backup-words.ts).
# Mode bisa berganti selama uji (data uji dipulihkan, ganti tampilan), jadi label fitur ini dicari dalam kedua istilah.
_MODERN_BACKUP_WORDS = [
    (r'Cadangkan & Pulihkan', 'Backup & Restore'),
    (r'\bCadangkan data\b', 'Backup manual'),
    (r'\bPulihkan data\b', 'Restore data'),
    (r'\bPulihkan cadangan\?', 'Restore backup data?'),
    (r'\bPulihkan$', 'Restore'),
    (r'\bBelum pernah dicadangkan\b', 'Belum pernah backup'),
    (r'\bdicadangkan\b', 'di-backup'),
    (r'\bCadangkan\b', 'Backup'),
    (r'\bcadangkan\b', 'backup'),
    (r'\bCadangan\b', 'Backup'),
    (r'\bcadangan\b', 'backup'),
]


def either(klasik_label):
    """(istilah Klasik, istilah Modern) dari label berisitilah Klasik; dipakai `find`/`tap`/`has`."""
    modern = klasik_label
    for pattern, replacement in _MODERN_BACKUP_WORDS:
        modern = re.sub(pattern, replacement, modern)
    return (klasik_label, modern)


def klasik_kept_label(label):
    """Label kartu "cadangan di HP ini" dalam istilah Klasik ("Backup pengaman, … Restore" → "Cadangan pengaman, … Pulihkan"), supaya
    kartu yang sama dikenali walau dibaca di mode berbeda (penting: kartu ini berisi data asli pemilik)."""
    return re.sub(r'\. Restore$', '. Pulihkan', re.sub(r'^Backup\b', 'Cadangan', label))


def _nav_bar_top():
    """Garis atas bilah navigasi HP (piksel). Aplikasi digambar sampai ke balik bilah ini (edge-to-edge), jadi uiautomator
    menganggap elemen di baliknya terlihat padahal ketukannya mengenai tombol navigasi (temuan uji malam 04/12/2026: tombol
    [Sesuaikan Stok] di balik bilah navigasi pada huruf 1,3)."""
    out = subprocess.run([ADB, '-s', SERIAL, 'shell', 'dumpsys', 'window'], capture_output=True, text=True, encoding='utf8',
                         errors='replace', creationflags=NOWIN).stdout
    found = re.search(r'ITYPE_NAVIGATION_BAR frame=\[\d+,(\d+)\]', out)
    return int(found.group(1)) if found else SCREEN_H


NAV_TOP = _nav_bar_top()


def find(label, exact=True, wait=8.0, scroll=False, where=None, tappable=False):
    """Elemen pertama berlabel/bertulisan `label` (tepat, atau awalan bila exact=False). Bisa menggulir ke bawah dulu.
    `tappable`: hanya elemen yang benar-benar bisa diketuk (tidak di balik bilah navigasi, di luar area gulirnya, atau
    tertutup bilah melayang); pemeriksaan "ada di layar" tidak memakainya."""
    end = time.time() + wait
    swipes = 0
    fallback = None
    while True:
        nodes = screen()
        # Isi halaman yang tergulir ke balik header tetap terbaca uiautomator, tetapi ketukannya mengenai header (Klasik:
        # pilihan Tambah/Kurang di balik header setelah keypad ditutup, putaran 7). Header ditandai tombol Kembali-nya
        back_button = next((n for n in nodes if n['desc'] == 'Kembali' and n['xy'][1] < y_at(0.17)), None)
        header_bottom = back_button['bottom'] if back_button else 0
        found = [n for n in nodes if n['size'][0] > 0 and matches(n, label, exact) and (where is None or where(n))
                 and (not tappable or (n['xy'][1] < NAV_TOP - 8 and in_viewport(n) and not is_covered(n, nodes)))
                 # Tombol sebaris dengan Kembali (aksi header, misalnya [Tambah Produk] Modern) tetap boleh diketuk
                 and (back_button is None or n['xy'][1] > header_bottom or abs(n['xy'][1] - back_button['xy'][1]) < 40)]
        # Tombol (berlabel aksesibilitas) didahulukan dari tulisan biasa: judul halaman "Sesuaikan Stok" bunyinya sama
        # dengan tombol simpannya
        found.sort(key=lambda n: 0 if n['desc'] else 1)
        # Yang cocok hanya judul di header (mis. "Sesuaikan Stok") padahal boleh menggulir: tombol berbunyi sama mungkin masih
        # di balik bilah navigasi (layar kecil, uji malam 04/12/2026), jadi digulir dulu; judul dipakai bila tombol tidak ada.
        # Hanya judul header: letaknya tidak ikut bergeser saat halaman digulir, jadi koordinatnya tetap benar
        # Dikenali dari tepi atasnya: judul 2 baris (huruf 1,3) lebih tinggi dari [Kembali], jadi tepi bawahnya melewati
        # tombol itu dan dulu dianggap bukan judul → judulnya yang diketuk, bukan [Sesuaikan Stok] (alur E, uji 05/12/2026)
        is_header_title = bool(found) and not found[0]['desc'] and back_button is not None and found[0]['top'] < header_bottom
        if found and not (scroll and is_header_title):
            return found[0]
        if found:
            fallback = fallback or found[0]
        if scroll and swipes >= 8 and fallback:
            return fallback
        # Gulir: 8 kali ke bawah dulu, lalu 10 kali ke atas (elemen bisa sudah terlewat di atas, misalnya isian formulir)
        if scroll and swipes < 18:
            guard()
            low, high = scroll_band(nodes)
            if swipes < 8:
                adb('shell', 'input', 'swipe', MID_X, str(low), MID_X, str(high), '350')
            else:
                adb('shell', 'input', 'swipe', MID_X, str(high), MID_X, str(low), '350')
            swipes += 1
            time.sleep(0.8)
            continue
        if time.time() > end:
            if fallback:
                return fallback
            raise Failed(f'tidak ketemu: "{label}"')
        time.sleep(0.6)


def field_bottom(focused):
    """Tepi bawah bingkai kolom yang sedang aktif (kotak berlabel "<label>: <isi>" yang memuat kotak teksnya). Bingkai yang
    terpotong keyboard juga dihitung tertutup (pemilik 03/12/2026, Log Q-462: dulu hanya titik tengah kotak teks yang
    diperiksa, sehingga bingkai bawah yang terpotong lolos)."""
    label = focused['desc'] or focused['hint']
    boxes = [n for n in screen() if 'EditText' not in n['cls'] and n['desc'] and label
             and (n['desc'] == label or n['desc'].startswith(label + ': ')) and n['top'] <= focused['xy'][1] <= n['bottom']]
    return min((n['bottom'] for n in boxes), default=focused['bottom'])


def keyboard_top():
    """Garis atas keyboard layar (piksel), atau None bila keyboard tertutup. uiautomator hanya membaca jendela aplikasi,
    jadi elemen di bawah keyboard tetap "terlihat" olehnya; letak keyboard dibaca dari jendela InputMethod."""
    if 'mInputShown=true' not in adb('shell', 'dumpsys', 'input_method'):
        return None
    region = re.search(r'touchable region=SkRegion\(\((\d+),(\d+),', adb('shell', 'dumpsys', 'window', 'InputMethod'))
    return int(region.group(2)) if region else None


def tap(label, exact=True, wait=8.0, scroll=False, where=None, pause=1.2):
    node = find(label, exact, wait, scroll, where, tappable=True)
    # Yang tertutup keyboard tidak bisa ditekan user (ketukannya mengenai tombol huruf): dilaporkan, bukan diketuk
    top = keyboard_top()
    if top is not None and node['xy'][1] >= top:
        raise Failed(f'"{label}" tertutup keyboard (elemen di y {node["xy"][1]}, keyboard mulai y {top})')
    guard()
    adb('shell', 'input', 'tap', str(node['xy'][0]), str(node['xy'][1]))
    time.sleep(pause)
    return node


def tap_even_if_covered(label, flow):
    """Seperti tap, tetapi bila elemennya tertutup keyboard: dicatat GAGAL (masalah nyata bagi user), keyboard ditutup
    dengan Kembali HP seperti yang akan dilakukan user, lalu diketuk supaya sisa alur tetap teruji."""
    try:
        return tap(label)
    except Failed as error:
        if 'tertutup keyboard' not in str(error):
            raise
        failures.append(f'GAGAL {flow}: {error}')
        print(failures[-1], flush=True)
        press_back()
        return tap(label)


def tap_if_present(label, exact=True, wait=2.0):
    try:
        return tap(label, exact, wait)
    except Failed:
        return None


def has(part, wait=6.0):
    """Ada teks/label yang MENGANDUNG `part` di layar (ditunggu sampai `wait` detik)."""
    end = time.time() + wait
    while True:
        parts = part if isinstance(part, tuple) else (part,)
        if any(p in n['text'] or p in n['desc'] for n in screen() for p in parts):
            return True
        if time.time() > end:
            return False
        time.sleep(0.5)


def press_back():
    guard()
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK')
    time.sleep(1.2)


def type_text(text):
    guard()
    # Diketik per potongan pendek dengan jeda: sekaligus, keyboard HP salah menerima campuran huruf-angka-tanda
    # ("TRX-261203-0014" masuk sebagai "TRX-26120666666663-0014", putaran 7). `input text` tidak menerima spasi apa
    # adanya: spasi ditulis %s
    for start in range(0, len(text), 3):
        adb('shell', 'input', 'text', text[start:start + 3].replace(' ', '%s'))
        time.sleep(0.25)
    time.sleep(0.6)
    # Isi kolom yang sedang aktif harus sama dengan yang diketik (kolom bisa berisi teks lain sebelumnya: cukup berakhiran)
    focused = next((n for n in screen() if n['focused'] and 'EditText' in n['cls']), None)
    if focused is not None and not focused['text'].endswith(text):
        raise Failed(f'ketikan masuk berbeda: "{focused["text"]}" (seharusnya "{text}")')


def keypad(digits):
    for d in digits:
        tap(d, pause=0.3)


def launch():
    adb('shell', 'am', 'force-stop', PKG)
    adb('shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1')
    time.sleep(6)
    # Tanda Dashboard yang selalu di bagian atas: di layar kecil + huruf 1,3 ubin menu ada di bawah layar pertama
    end = time.time() + 20
    while not is_dashboard({n['desc'] for n in screen()} | {n['text'] for n in screen()}):
        if time.time() > end:
            raise Failed('Dashboard tidak tampil setelah aplikasi dibuka')
        time.sleep(1)


def is_dashboard(labels):
    """Dashboard: ada ubin "Catat Transaksi" atau judul "Ringkasan hari ini", dan tidak ada tombol Kembali (halaman lain
    selalu punya)."""
    return ('Catat Transaksi' in labels or 'Ringkasan hari ini' in labels) and 'Kembali' not in labels


def go_dashboard():
    """Kembali ke Dashboard dengan tombol Kembali HP (paling banyak 6 kali); bila aplikasi tertutup, dibuka lagi."""
    for _ in range(6):
        if not is_foreground():
            launch()
            return
        nodes = screen()
        if is_dashboard({n['desc'] for n in nodes} | {n['text'] for n in nodes}):
            # Dashboard bisa masih tergulir ke bawah (mis. dari ubin Backup); digulir ke atas supaya tombol Pengaturan Toko
            # di header terlihat
            for _ in range(2):
                adb('shell', 'input', 'swipe', MID_X, str(y_at(0.30)), MID_X, str(y_at(0.85)), '200')
                time.sleep(0.5)
            return
        press_back()
    launch()


def clear_test_cart():
    """Kosongkan keranjang data uji (hanya dipakai bersama --data-uji-di-hp). Setiap pengukuran dan foto menambah barang ke
    keranjang, dan keranjang tersimpan antar-uji; dengan belasan barang di keranjang, mencari produk yang belum di keranjang
    makin lama (uji menyeluruh 10/12/2026: puluhan menit per tahap)."""
    go_dashboard()
    tap('Catat Transaksi', scroll=True)
    if has('Lihat Keranjang', wait=3):
        tap('Lihat Keranjang', exact=False)
        tap('Kosongkan keranjang')
        # Tombol konfirmasi di dialog: yang terakhir berlabel Kosongkan (yang di header tertutup dialog)
        tap('Kosongkan', where=lambda n: n['xy'][1] > y_at(0.3))
        time.sleep(0.8)
    go_dashboard()


def is_kept_card(node):
    # Klasik "… . Pulihkan", Modern "… . Restore" (Log Q-472)
    return node['desc'].endswith(('. Pulihkan', '. Restore'))


def open_kept_list():
    go_dashboard()
    tap(either('Cadangkan & Pulihkan'), scroll=True)
    tap(either('Atau pilih cadangan di HP ini'), exact=False, scroll=True)
    time.sleep(0.8)


def kept_cards():
    """Label semua kartu "cadangan di HP ini" (digulir sampai bawah)."""
    seen = []
    for _ in range(6):
        fresh = [n['desc'] for n in screen() if is_kept_card(n) and n['desc'] not in seen]
        if not fresh:
            break
        seen += fresh
        guard()
        adb('shell', 'input', 'swipe', MID_X, str(y_at(0.73)), MID_X, str(y_at(0.43)), '350')
        time.sleep(0.8)
    return [klasik_kept_label(label) for label in seen]


def open_restore_dialog(card_label):
    """Tekan kartu cadangan → dialog "Pulihkan cadangan?"; hasilnya kalimat ringkasan (jumlah produk/transaksi/pelanggan)."""
    tap(either(card_label), scroll=True)
    find(either('Pulihkan cadangan?'), wait=30)
    return next((n['text'] for n in screen() if n['text'].startswith('Semua data di HP ini diganti')), '')


def confirm_restore():
    # Tombol dialog tepat "Pulihkan" (judulnya "Pulihkan cadangan?" juga berawalan sama)
    tap(either('Pulihkan'), exact=True)
    # Setelah pulih, aplikasi kembali ke Dashboard (router.back) dengan pesan "Data dipulihkan dari cadangan …". Pesan
    # bisa terlewat (hanya ±4 detik, temuan 04/12/2026), jadi Dashboard yang sudah tampil juga dianggap berhasil; yang
    # memastikan data asli tersimpan tetap pemeriksaan Cadangan pengaman baru di main()
    if has('Data dipulihkan', wait=120):
        return
    labels = {n['desc'] for n in screen()} | {n['text'] for n in screen()}
    if not is_dashboard(labels):
        # Foto + isi layar saat gagal, untuk mencari penyebabnya (terjadi sesekali di huruf 1,3: 04/12 dan 05/12/2026)
        os.makedirs(FAIL_DIR, exist_ok=True)
        with open(os.path.join(FAIL_DIR, 'persiapan-pulihkan-gagal.png'), 'wb') as shot:
            shot.write(subprocess.run([ADB, '-s', SERIAL, 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
        with open(os.path.join(FAIL_DIR, 'persiapan-pulihkan-gagal.txt'), 'w', encoding='utf-8') as dump:
            dump.write('\n'.join(sorted(label for label in labels if label)))
        raise Failed('pesan "Data dipulihkan" tidak muncul dan Dashboard tidak tampil')


def is_test_data(summary):
    """Ringkasan dialog pemulihan berisi data uji: nama toko uji ("Toko Uji HP …") atau ≥ MIN_TEST_PRODUCTS produk."""
    products = re.search(r'(\d+) produk', summary)
    return 'Toko Uji HP' in summary or bool(products and int(products.group(1)) >= MIN_TEST_PRODUCTS)


def restore(card_label, expect_owner=False):
    """`expect_owner`: kartu ini seharusnya berisi data asli pemilik. Isinya dicocokkan dulu; bila ternyata data uji, TIDAK
    dipulihkan (Batal) dan uji melapor GAGAL. Temuan 06/12/2026: kartu "data asli" berisi data uji, skrip tetap memulihkannya
    lalu melapor berhasil, sehingga HP tertinggal berisi data uji."""
    summary = open_restore_dialog(card_label)
    if expect_owner and is_test_data(summary):
        tap('Batal')
        raise Failed(f'kartu data asli ternyata berisi data uji ({summary[:120]}); tidak dipulihkan. Pulihkan manual dari '
                     'cadangan otomatis harian yang berisi data pemilik')
    confirm_restore()


# Data uji = cadangan berisi banyak produk (data uji kinerja ±500 produk). Temuan 05/12/2026: aturan lama "cadangan terbaru
# yang berisi produk" memilih cadangan malam pemilik (1 produk), karena cadangan malam itu lebih baru dari cadangan data uji
MIN_TEST_PRODUCTS = 100


def restore_test_data(cards):
    """Pulihkan cadangan terbaru berisi data uji (≥ MIN_TEST_PRODUCTS produk). Cadangan otomatis harian dilewati tanpa
    dibuka: isinya selalu data pemilik (data uji menyimpan sakelar cadangan otomatis mati). Lainnya dilewati (Batal)."""
    for card in cards:
        if card.startswith('Cadangan otomatis harian'):
            continue
        open_kept_list()
        summary = open_restore_dialog(card)
        products = re.search(r'(\d+) produk', summary)
        if products and int(products.group(1)) >= MIN_TEST_PRODUCTS:
            print(f'Memulihkan cadangan untuk uji: {card} ({summary.split(": ", 1)[-1].split(".")[0]})', flush=True)
            confirm_restore()
            return card
        tap('Batal')
    return None


def pick_product():
    """Kartu/baris produk pertama yang tidak Habis dan stoknya ≥ 2 pcs. Label kartu Catat Transaksi "nama, harga, stok";
    baris Kelola Produk "nama. rincian" — keduanya memuat "<angka> pcs" dan "Habis" bila stok kosong."""
    def is_usable(node):
        label = node['desc']
        stock = re.search(r'(\d[\d.]*) pcs', label)
        # Angka ribuan memakai titik (1.200 pcs)
        # Produk yang sudah di keranjang dilewati: kartunya membuka "Ubah Item", bukan Isi Jumlah (uji 05/12/2026)
        return 'Habis' not in label and 'Di keranjang' not in label and stock is not None and int(stock.group(1).replace('.', '')) >= 2
    # Hanya kartu yang terlihat UTUH (setinggi kartu terbesar di layar): kartu yang sebagian di balik bilah "1 item · Total"
    # atau tombol [Scan] dilaporkan Android sebagai potongan kecil, dan ketukannya bisa mengenai bilah itu (uji 05/12/2026,
    # Modern 360×640: "Air Mineral Aqua 1 L" diketuk dua kali tanpa membuka Isi Jumlah). Belum ada yang utuh → digulir.
    # 25 kali: keranjang uji bisa berisi belasan produk sisa alur sebelumnya, jadi produk pertama yang belum di keranjang bisa
    # beberapa layar di bawah (uji menyeluruh 10/12/2026: 8 kali kurang, lalu kartu setengah tertutup bilah keranjang diketuk)
    for _ in range(25):
        nodes = screen()
        # Bilah/tombol yang melayang di atas daftar di bagian bawah: [Scan], "1 item · Total", [Lihat Keranjang]. Mereka
        # digambar SESUDAH kartu dan berada di area gulir lain (Android melaporkan area layar penuh, bukan area daftar);
        # panel putih di baliknya tidak terbaca sebagai elemen. Jadi kartu harus SELURUHNYA di atas penutup teratas itu
        def cover_top(card):
            tops = [o['top'] for o in nodes[card.get('end', len(nodes)):] if o['viewport'] != card['viewport']
                    and o['xy'][1] > SCREEN_H * 0.5 and o['size'][1] > 0 and (o['desc'] or o['text'])]
            return min(tops + [NAV_TOP])
        usable = [n for n in nodes if n['size'][1] > 0 and is_usable(n) and in_viewport(n) and n['bottom'] <= cover_top(n) - 4
                  and not is_covered(n, nodes)]
        tallest = max((n['size'][1] for n in usable), default=0)
        whole = [n for n in usable if n['size'][1] >= tallest * 0.9]
        if whole and tallest >= 40 * PX_PER_DP:
            return whole[0]
        guard()
        adb('shell', 'input', 'swipe', MID_X, str(y_at(0.65)), MID_X, str(y_at(0.45)), '350')
        time.sleep(0.8)
    return find('', exact=False, wait=10, scroll=True, where=is_usable, tappable=True)


def add_to_cart(product_desc):
    """Masukkan 1 pcs produk ke keranjang. Keranjang tersimpan antar-alur (mis. foto/ukur halaman Keranjang mengisinya),
    sehingga produk yang sudah ada di keranjang membuka "Ubah Item" (tanpa [Tambah ke Keranjang]): cukup kembali, produknya
    sudah ada (temuan uji malam 04/12/2026)."""
    # Halaman produk harus benar-benar terbuka (keypad atau "Ubah Item"); ketukan yang meleset diulang sekali (uji 05/12/2026:
    # Klasik 360×640 tetap di daftar produk lalu gagal "tidak ketemu 1")
    for _attempt in range(2):
        tap(product_desc)
        # Data besar: halaman bisa terbuka lebih dari 2 detik setelah diketuk (uji 05/12/2026)
        if has('Ubah Item', wait=4):
            tap('Kembali')
            return
        if wait_keypad(4):
            break
    else:
        raise Failed(f'halaman Isi Jumlah tidak terbuka setelah "{product_desc.split(",")[0]}" diketuk dua kali')
    check_keypad_room('Isi Jumlah', 'Jumlah:')
    # Pesan salah isi yang BARU muncul saat mengetik juga harus terlihat di atas keypad (pemilik 05/12/2026): jumlah melebihi
    # stok → pesan "stok tidak cukup" di bawah kolom; lalu dikosongkan dan diisi 1
    for _digit in '9999':
        tap('9', pause=0.2)
    time.sleep(0.8)
    check_keypad_room('Isi Jumlah (pesan stok kurang)', 'Jumlah:')
    tap('Kosongkan', pause=0.4)
    tap('1', pause=0.4)
    # Layar sesak (layar kecil + huruf besar): [Tambah ke Keranjang] tertutup keypad selama keypad terbuka (Log Q-483 c), jadi
    # seperti user: [Tutup] dulu. Tanpa ini ketukannya mengenai [Tutup] keypad (cek-keypad 05/12/2026)
    if wait_keypad(0.5):
        tap(KEYPAD_CLOSE, pause=0.6)
    tap('Tambah ke Keranjang')


results = []
failures = []
# Mode tampilan yang sedang diuji (untuk nama catatan tata letak)
active_mode = {'name': '?'}
# [Tutup keypad] bertuliskan "Tutup" saja bila berbagi baris dengan [Kosongkan]/[Hapus] di HP pendek (Log Q-480)
KEYPAD_CLOSE = ('Tutup keypad', 'Tutup')
DIGIT_KEYS = {str(d) for d in range(10)}


def keypad_keys(nodes):
    """Tombol angka keypad buatan Cuanku yang sedang tampil (label "0"–"9")."""
    return [n for n in nodes if n['desc'] in DIGIT_KEYS and n['size'][0] > 0 and n['size'][1] > 0 and n['xy'][1] < SCREEN_H]


def wait_keypad(wait=2.0):
    """Keypad angka terbuka (tombol 7 tampil); ditunggu sampai `wait` detik."""
    end = time.time() + wait
    while True:
        if any(n['desc'] == '7' for n in keypad_keys(screen())):
            return True
        if time.time() > end:
            return False
        time.sleep(0.4)


def layout_fail(page, problem):
    """Masalah tata letak: dicatat GAGAL (dengan foto layar) tanpa menghentikan alur, supaya alur lain tetap diuji."""
    name = f'[{active_mode["name"]}] tata letak {page}'
    os.makedirs(FAIL_DIR, exist_ok=True)
    stem = os.path.join(FAIL_DIR, re.sub(r'\W+', '-', name)[:60])
    with open(stem + '.png', 'wb') as shot:
        shot.write(subprocess.run([ADB, '-s', SERIAL, 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
    failures.append(f'GAGAL {name}: {problem}')
    print(failures[-1], flush=True)


def check_keypad_room(page, field_prefix):
    """Saat keypad terbuka, kolom yang diisi (label aksesibilitas berawalan `field_prefix`) harus terlihat utuh di antara
    header dan keypad, dan baris 7-8-9 tidak boleh tertutup header (pemilik 05/12/2026: "sedetail mungkin menangkap
    permasalahan yang ada")."""
    nodes = screen()
    keys = keypad_keys(nodes)
    if not keys:
        layout_fail(page, 'keypad tidak tampil')
        return
    keypad_top = min(n['top'] for n in keys)
    back = next((n for n in nodes if n['desc'] == 'Kembali' and n['xy'][1] < y_at(0.2)), None)
    header_bottom = back['bottom'] if back else 0
    # Judul header 2 baris (huruf 1,3) lebih tinggi dari [Kembali]: batas header = dasar elemen header yang terbawah
    if back:
        header_bottom = max([header_bottom] + [n['bottom'] for n in nodes if n['size'][1] > 0 and n['top'] <= back['top'] + 8
                                               and n['top'] > 0 and n['bottom'] < y_at(0.3)])
    problems = []
    key_seven = next((n for n in keys if n['desc'] == '7'), None)
    if key_seven and key_seven['top'] < header_bottom - 2:
        problems.append('baris 7-8-9 tertutup header')
    # Tombol bilah bawah halaman tidak boleh tampil di area keypad (Modern: tombol berbayangan tergambar di atas keypad dan
    # menutupi [Kosongkan] [Tutup] [Hapus], uji 05/12/2026, Log Q-493)
    # Bertumpuk = bagian atas tombol bilah lebih tinggi dari dasar tombol keypad terbawah ([Kosongkan]/[Hapus], atau angka).
    # Di layar biasa bilahnya memang di BAWAH keypad (tidak bertumpuk), jadi itu bukan masalah (positif palsu foto-normal)
    action_keys = [n for n in nodes if n['desc'] in ('Kosongkan', 'Hapus') and n['size'][1] > 0]
    keypad_bottom = max(n['bottom'] for n in (action_keys or keys))
    for bar_label in ('Tambah ke Keranjang', 'Simpan Transaksi'):
        bar_button = next((n for n in nodes if n['desc'] == bar_label and n['size'][1] > 0 and n['bottom'] > keypad_top + 2
                           and n['top'] < keypad_bottom - 2), None)
        if bar_button:
            problems.append(f'[{bar_label}] tampil di area keypad (menimpa tombol keypad)')
    field = next((n for n in nodes if n['desc'].startswith(field_prefix) and n['size'][1] > 0), None)
    # Android melaporkan ukuran bagian kolom yang TERLIHAT (sudah terpotong header), jadi kolom yang sebagian tertutup
    # tampak "di dalam layar". Kolom isian setinggi ≥ 48 dp; lebih pendek dari itu = terpotong (temuan 05/12/2026,
    # Isi Jumlah Klasik 360×640: hanya "0 pcs" yang terlihat)
    visible_dp = round(field['size'][1] / PX_PER_DP) if field else 0
    if not field:
        problems.append(f'kolom "{field_prefix}" tidak ada di layar')
    elif visible_dp < 46:
        problems.append(f'kolom "{field_prefix}" terpotong (hanya {visible_dp} dp yang terlihat)')
    elif field['bottom'] > keypad_top + 2:
        problems.append(f'kolom "{field_prefix}" tertutup keypad (bawah kolom {field["bottom"]}, atas keypad {keypad_top})')
    elif field['top'] < header_bottom - 2:
        problems.append(f'kolom "{field_prefix}" tertutup header (atas kolom {field["top"]}, bawah header {header_bottom})')
    # Keterangan tepat di bawah kolom (pesan, peringatan, batas) juga harus terlihat di atas keypad (pemilik 05/12/2026:
    # "pastikan informasi di bawah kolom (jika ada) juga ikut terlihat!"): teks yang mulai paling jauh 16 dp di bawah kolom
    if field:
        left, right = field['xy'][0] - field['size'][0] / 2, field['xy'][0] + field['size'][0] / 2
        # Judul kolom berikutnya ("Alasan (wajib diisi)", "Keterangan (opsional)") dan judul bagian (android.view.View, misalnya "Pengaturan Harga") bukan keterangan kolom ini: boleh tertutup
        # (positif palsu Sesuaikan Stok, uji 05/12/2026 huruf 1,3)
        notes = [n for n in nodes if n['text'] and n['desc'] not in DIGIT_KEYS and field['bottom'] - 2 <= n['top'] <= field['bottom'] + 16 * PX_PER_DP
                 and left - 4 <= n['xy'][0] <= right + 4 and n['cls'] != 'android.view.View' and not re.search(r'\((wajib diisi|opsional)\)\s*$', n['text'])]
        hidden = [n for n in notes if n['bottom'] > keypad_top + 2]
        if hidden:
            problems.append(f'keterangan di bawah kolom "{field_prefix}" tertutup keypad: "{hidden[0]["text"][:60]}"')
    # Judul kolom (mis. "Jumlah (wajib diisi)") tepat di atas kolom juga harus terlihat di bawah header (pemilik 05/12/2026:
    # "judul kolom ketika keypad terbuka tidak tertutup kan?")
    if field:
        name = field_prefix.rstrip(':')
        # Klasik: judul tepat di atas kolom. Modern: judul menempel di garis atas kolom (gaya Material), jadi boleh sedikit
        # masuk ke bingkai kolom
        label = next((n for n in nodes if n['text'].startswith(name) and not n['desc'] and n['top'] <= field['top'] + 8 * PX_PER_DP
                      and field['top'] - n['bottom'] < 40 * PX_PER_DP), None)
        if label is None or label['size'][1] < 8 * PX_PER_DP:
            problems.append(f'judul kolom "{name}" tidak terlihat (tergulir ke balik header)')
        elif label['top'] < header_bottom - 2:
            problems.append(f'judul kolom "{name}" tertutup header (atas judul {label["top"]}, bawah header {header_bottom})')
    if problems:
        layout_fail(page, '; '.join(problems))


def step(name, work):
    try:
        detail = work()
        results.append(f'OK    {name}{f" ({detail})" if detail else ""}')
        print(results[-1], flush=True)
        return True
    except NotForeground:
        raise
    except Exception as error:  # noqa: BLE001 — setiap kegagalan dicatat lalu alur berikutnya tetap dicoba
        os.makedirs(FAIL_DIR, exist_ok=True)
        stem = os.path.join(FAIL_DIR, re.sub(r'\W+', '-', name)[:50])
        with open(stem + '.png', 'wb') as shot:
            shot.write(subprocess.run([ADB, '-s', SERIAL, 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
        with open(stem + '.txt', 'w', encoding='utf8') as dump:
            dump.write('\n'.join(f"{n['desc']!r} | {n['text']!r} | {n['cls']}" for n in screen()))
        failures.append(f'GAGAL {name}: {error}')
        print(failures[-1], flush=True)
        try:
            go_dashboard()
        except Exception:  # noqa: BLE001
            launch()
        return False


# ── Alur-alur ──────────────────────────────────────────────────────────────────────────────────────────────────────────

def flow_backup_sheet():
    go_dashboard()
    tap(either('Cadangkan & Pulihkan'), scroll=True)
    tap(either('Buat Cadangan'))
    find(either('Simpan cadangan ke'), wait=30)
    press_back()
    if has(either('Simpan cadangan ke'), wait=1.5):
        raise Failed('lembar "Simpan cadangan ke" masih terbuka setelah Kembali HP')
    find(either('Buat Cadangan'), wait=3)


def flow_cash_sale():
    go_dashboard()
    # Ubin Catat Transaksi bisa di bawah layar pertama (Klasik 360×640: kartu Ringkasan memenuhi layar, uji 05/12/2026)
    tap('Catat Transaksi', scroll=True)
    product = pick_product()
    add_to_cart(product['desc'])
    tap('Lihat Keranjang')
    tap('Lanjut Bayar')
    tap_if_present('Tunai')
    # Keypad Rupiah: kolom Uang Diterima harus terlihat di atas keypad (Log Q-480)
    tap_if_present('Uang Diterima', exact=False)
    if wait_keypad(3):
        check_keypad_room('Pembayaran', 'Uang Diterima')
    tap('Uang Pas')
    tap('Simpan Transaksi')
    # Dialog yang bisa muncul tergantung keadaan: konfirmasi simpan, atau jam HP tampak salah
    tap_if_present('Simpan')
    tap_if_present('Simpan saja')
    saved = find('Tersimpan · TRX-', exact=False, wait=15)
    # Nomor transaksi dipakai alur H (Batalkan Transaksi)
    number = re.search(r'TRX-\d+-\d+', saved['text'] or saved['desc'])
    last_sale['number'] = number.group(0) if number else ''
    return f"{product['desc'].split(',')[0]}, {saved['text'] or saved['desc']}"


def flow_debt_sale_new_customer():
    go_dashboard()
    tap('Catat Transaksi', scroll=True)
    add_to_cart(pick_product()['desc'])
    tap('Lihat Keranjang')
    tap('Lanjut Bayar')
    tap('Hutang')
    # Hutang tanpa pelanggan langsung membuka Pilih Pelanggan; bila belum terbuka, kolom Pelanggan diketuk
    if not has('Pilih Pelanggan', wait=3):
        tap('Pelanggan: ', exact=False)
    # Huruf di belakang jam (A, B, …) membuat nama unik per mode dalam satu putaran
    name = test_customer['name'] = f'Uji HP {RUN_TAG}{chr(ord("A") + len(results))}'
    search = tap('Cari nama pelanggan')
    # Kolom yang diketuk harus tetap aktif (kelas bug Q-456: ketukan pada kolom ikut menutup keyboard)
    if not any(n['focused'] and 'EditText' in n['cls'] for n in screen()):
        raise Failed('kolom "Cari nama pelanggan" tidak aktif setelah diketuk')
    type_text(name)
    tap_even_if_covered('Tambah Pelanggan', 'C Hutang: tombol di lembar Pilih Pelanggan')
    tap_even_if_covered('Simpan Pelanggan', 'C Hutang: tombol di dialog Tambah Pelanggan')
    find(f'Pelanggan: {name}', wait=6)
    tap('Simpan sebagai Hutang')
    # Hutang selalu dikonfirmasi dulu (nama + sisa hutang)
    find('Catat sebagai hutang?', wait=5)
    tap('Simpan')
    tap_if_present('Simpan saja')
    if not has('Belum lunas', wait=15):
        raise Failed('Layar Nota tanpa "Belum lunas"')
    return f'pelanggan {name}, kolom cari {search["xy"]}'


def flow_pay_debt():
    name = test_customer['name']
    go_dashboard()
    tap('Hutang', scroll=True)
    # Daftar Hutang urut dari hutang terbesar (bisa ratusan pelanggan): dicari lewat kolom Cari, lalu keyboard ditutup
    tap('Cari nama pelanggan')
    type_text(name)
    press_back()
    tap(f'{name},', exact=False)
    tap('Terima Pembayaran')
    tap('Bayar penuh', exact=False)
    # Lembar Bayar Hutang: tulisan [Simpan Pembayaran] maksimal 2 baris (pemilik 05/12/2026: di layar kecil sempat 3 baris,
    # Log Q-482); foto lembarnya disimpan untuk diperiksa
    label = next((n for n in screen() if n['text'] == 'Simpan Pembayaran'), None)
    # 2 baris Klasik = 18 × 1,4 × 2 = 50 dp; 3 baris = 75 dp
    if label and label['size'][1] / PX_PER_DP > 56:
        layout_fail('Bayar Hutang', f'tulisan [Simpan Pembayaran] lebih dari 2 baris (tinggi {round(label["size"][1] / PX_PER_DP)} dp)')
    if 'foto' in OPTIONS:
        with open(os.path.join(OPTIONS['foto'], f"{OPTIONS.get('tag') or 'hp'}-{active_mode['name'].lower()}-bayar-hutang.png"), 'wb') as shot:
            shot.write(subprocess.run([ADB, '-s', SERIAL, 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
    tap('Simpan Pembayaran')
    tap_if_present('Selesai', wait=6)
    go_dashboard()
    tap('Hutang', scroll=True)
    tap('Cari nama pelanggan')
    type_text(name)
    press_back()
    if has(f'{name},', wait=2):
        raise Failed('pelanggan uji masih ada di daftar Hutang setelah dilunasi')


def flow_adjust_stock():
    go_dashboard()
    tap('Kelola Produk & Stok', scroll=True)
    product = pick_product()
    tap(product['desc'])
    # Lembar pilihan produk hanya Edit / Hapus; Sesuaikan Stok ada di halaman Edit Produk
    tap('Edit Produk')
    tap('Sesuaikan Stok', scroll=True)
    # Tanda halaman terbuka dari bagian atasnya: di layar kecil + huruf 1,3 "Ringkasan Perubahan" ada di bawah layar pertama
    stock_text = find('Stok saat ini ', exact=False, wait=10)['text']
    stock_before = int(re.search(r'([\d.]+) pcs', stock_text).group(1).replace('.', ''))
    # Kembali HP saat keypad terbuka: keypad ditutup dulu, halaman tetap (aturan tumpukan halaman)
    tap('Jumlah:', exact=False)
    if not wait_keypad(4):
        raise Failed('keypad tidak terbuka setelah kolom Jumlah diketuk')
    check_keypad_room('Sesuaikan Stok', 'Jumlah:')
    press_back()
    if wait_keypad(1):
        raise Failed('keypad masih terbuka setelah Kembali HP')
    find('Stok saat ini ', exact=False, wait=3, scroll=True)
    # Ketukan "Kurang" harus benar-benar memilih Kurang (radio checked). Di Klasik putaran 6 (03/12/2026) ketukan tepat
    # setelah keypad ditutup tidak mengubah pilihan → tersimpan "Tambah 1". Bila ketukan pertama meleset, dicatat (bisa juga
    # dialami user yang cepat) lalu dicoba sekali lagi setelah tata letak tenang
    def is_kurang_checked():
        raw = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
        return re.search(r'content-desc="Kurang"[^>]*checked="true"', raw) is not None
    # Jenis Penyesuaian ada di atas formulir; setelah keypad ditutup halaman bisa masih tergulir ke bawah → gulir ke atas
    for _ in range(2):
        guard()
        adb('shell', 'input', 'swipe', MID_X, str(y_at(0.30)), MID_X, str(y_at(0.81)), '250')
        time.sleep(0.6)
    tap('Kurang')
    if not is_kurang_checked():
        failures.append('GAGAL E: ketukan pertama "Kurang" (tepat setelah keypad ditutup) tidak memilih Kurang')
        print(failures[-1], flush=True)
        time.sleep(1.5)
        tap('Kurang')
        if not is_kurang_checked():
            raise Failed('"Kurang" tetap tidak terpilih setelah diketuk dua kali')
    tap('Jumlah:', exact=False)
    keypad('1')
    tap_if_present(KEYPAD_CLOSE)
    tap('Alasan', scroll=True)
    tap('Koreksi Stok')
    # Ringkasan sebelum simpan harus berlabel "Stok: dari N pcs menjadi N−1 pcs" (memisahkan salah isi formulir dari salah
    # tampil setelah simpan)
    summary = next((n['desc'] for n in screen() if n['desc'].startswith('Stok: ')), None)
    if summary is None:
        summary = find('Stok: ', exact=False, scroll=True, wait=4)['desc']
    if f'menjadi {stock_before - 1} pcs' not in summary.replace('.', ''):
        raise Failed(f'Ringkasan sebelum simpan: "{summary}" (seharusnya {stock_before} → {stock_before - 1} pcs)')
    tap('Sesuaikan Stok', scroll=True)
    # Pesan "Stok berhasil disesuaikan" cepat hilang; yang pasti: kembali ke Edit Produk dengan stok berkurang 1
    expected = f'Stok Saat Ini: {stock_before - 1:,} pcs'.replace(',', '.')
    try:
        # Layar kecil: halaman Edit Produk kadang baru tergambar ulang setelah >10 detik (uji 10/12/2026, foto saat gagal sudah
        # menampilkan stok yang benar), jadi tunggu lebih lama
        find(expected, wait=25)
    except Failed:
        raise Failed(f'setelah simpan tidak tampil "{expected}" di Edit Produk') from None
    # Kembali ke Edit Produk: tanpa isian lain yang diubah, [Simpan Perubahan] = selesai dan keluar
    tap_if_present('Simpan Perubahan', wait=4)
    return f"{product['desc'].split(',')[0]}, stok {stock_before} → {stock_before - 1} pcs"


def flow_text_field():
    go_dashboard()
    tap('Pengaturan Toko', scroll=True)
    # Edisi skripsi: "Nama toko"; edisi lengkap: "Nama di nota"
    try:
        field = find('Nama toko', scroll=True, wait=4, where=lambda n: 'EditText' in n['cls'], tappable=True)
    except Failed:
        field = find('Nama di nota', scroll=True, wait=4, where=lambda n: 'EditText' in n['cls'], tappable=True)
    guard()
    adb('shell', 'input', 'tap', str(field['xy'][0]), str(field['xy'][1]))
    time.sleep(1)
    focused = next((n for n in screen() if n['focused'] and 'EditText' in n['cls']), None)
    if focused is None:
        raise Failed('kolom nama tidak aktif setelah diketuk (kelas bug Q-456)')
    # Kolom yang sedang diketik harus terlihat di atas keyboard (halaman bergeser); bila tidak, user mengetik "buta"
    top = keyboard_top()
    if top is not None and field_bottom(focused) > top:
        failures.append(f'GAGAL F kolom teks: kolom yang diketik tertutup keyboard (bingkai bawah y {field_bottom(focused)}, '
                        f'keyboard mulai y {top})')
        print(failures[-1], flush=True)
    # Kosongkan isi lama: kursor ke ujung lalu hapus satu per satu
    adb('shell', 'input', 'keyevent', 'KEYCODE_MOVE_END')
    adb('shell', 'input', 'keyevent', *(['KEYCODE_DEL'] * 45))
    type_text(f'Toko Uji HP {RUN_TAG}')
    # Ketuk tulisan biasa di luar kolom yang masih terlihat di atas keyboard (di dalam area gulir, di bawah header) →
    # keyboard ditutup dan isian disimpan (Log Q-435). Yang diketuk judul kelompok (peran header, kelas android.view.View),
    # bukan TextView biasa yang bisa jadi tulisan di dalam tombol. Judul halaman tidak dipakai: di luar area gulir. Ikon
    # (huruf dari font ikon, wilayah Unicode U+F0000 ke atas) dilewati
    top = keyboard_top() or y_at(0.9)
    nodes_now = screen()
    plain = next((n for n in nodes_now if n['cls'] == 'android.view.View' and n['text'] and not n['desc']
                  # Harus benar-benar terlihat: judul yang tergulir ke balik header terbaca uiautomator, tetapi ketukannya
                  # mengenai header (uji malam layar kecil + huruf 1,3, 04/12/2026)
                  and in_viewport(n) and not is_covered(n, nodes_now)
                  and y_at(0.15) < n['xy'][1] < top - 60 and ord(n['text'][0]) < 0xF0000), None)
    if plain is None:
        # Huruf 1,3 di layar kecil: di atas keyboard hanya terlihat kalimat keterangan kolom ("Tampil di Dashboard dan …",
        # uji 05/12/2026). Kalimat panjang (bukan label tombol yang pendek) juga tulisan biasa di luar kolom
        plain = next((n for n in nodes_now if n['cls'] == 'android.widget.TextView' and len(n['text']) > 25 and not n['desc']
                      and in_viewport(n) and not is_covered(n, nodes_now)
                      and y_at(0.15) < n['xy'][1] < top - 60 and ord(n['text'][0]) < 0xF0000), None)
    if plain is None:
        raise Failed('tidak ada tulisan di luar kolom yang bisa diketuk di atas keyboard')
    guard()
    adb('shell', 'input', 'tap', str(plain['xy'][0]), str(plain['xy'][1]))
    time.sleep(1.0)
    # Pesan "… disimpan." hanya tampil sebentar (bisa lewat sebelum layar terbaca), jadi yang diperiksa: keyboard tertutup
    # dan kolom tidak aktif lagi (onBlur = tersimpan), lalu isinya tetap ada saat halaman dibuka ulang
    if keyboard_top() is not None or any(n['focused'] and 'EditText' in n['cls'] for n in screen()):
        raise Failed('ketuk di luar kolom tidak menutup keyboard / kolom masih aktif (kelas bug Q-435)')
    go_dashboard()
    tap('Pengaturan Toko', scroll=True)
    find(f'Toko Uji HP {RUN_TAG}', scroll=True, wait=4)


def type_into(label, text, flow):
    """Ketuk kolom teks berlabel `label`, pastikan aktif dan terlihat di atas keyboard (dicatat bila tertutup), lalu ketik."""
    # Awalan: label kolom bisa berekor, misalnya "Tulis alasannya (opsional)"
    field = find(label, exact=False, scroll=True, where=lambda n: 'EditText' in n['cls'], tappable=True)
    guard()
    adb('shell', 'input', 'tap', str(field['xy'][0]), str(field['xy'][1]))
    time.sleep(1)
    # Saran isi otomatis Android (jendela kecil di atas kolom, mis. nomor barcode yang pernah diketik) bisa membuat kolom
    # aktif tidak terbaca sesaat (uji 05/12/2026 Barcode huruf 1,3): dicoba lagi; keyboard terbuka = kolom memang aktif
    focused = None
    for _ in range(3):
        focused = next((n for n in screen() if n['focused'] and 'EditText' in n['cls']), None)
        if focused is not None:
            break
        time.sleep(0.8)
    if focused is None and keyboard_top() is not None:
        # Posisi kolom dibaca ulang: halaman sudah bergeser supaya kolom di atas keyboard (posisi sebelum diketuk = salah)
        focused = find(label, exact=False, wait=2, where=lambda n: 'EditText' in n['cls'])
    if focused is None:
        raise Failed(f'kolom "{label}" tidak aktif setelah diketuk')
    top = keyboard_top()
    if top is not None and field_bottom(focused) > top:
        failures.append(f'GAGAL {flow}: kolom "{label}" tertutup keyboard saat diketik (bingkai bawah y {field_bottom(focused)}, keyboard mulai y {top})')
        print(failures[-1], flush=True)
    type_text(text)


def close_keyboard():
    """Tutup keyboard dengan Kembali HP, hanya bila keyboard memang terbuka (bila tidak, Kembali akan pindah halaman)."""
    if keyboard_top() is not None:
        press_back()


def flow_add_product():
    """G: Tambah Produk lengkap — kolom teks, keypad, kategori baru lewat dialog berkolom teks, Barcode di bagian bawah."""
    flow = 'G Tambah Produk'
    name = f'Produk Uji HP {RUN_TAG}{chr(ord("A") + len(results))}'
    go_dashboard()
    tap('Kelola Produk & Stok', scroll=True)
    tap('Tambah Produk')
    type_into('Nama Produk', name, flow)
    close_keyboard()
    tap('Kategori', exact=False, where=lambda n: n['desc'].startswith('Kategori'))
    tap('Tambah kategori baru')
    type_into('Nama kategori', f'Kategori Uji {RUN_TAG}{chr(ord("A") + len(results))}', flow)
    # Tombol dialog harus bisa ditekan selagi keyboard terbuka (dialog naik di atas keyboard, Q-459)
    tap_even_if_covered('Simpan Kategori', f'{flow}: tombol di dialog Tambah kategori baru')
    # Urut dari atas ke bawah seperti di formulir; Harga Beli baru bisa diisi setelah Stok Saat Ini
    # Barcode juga lewat keypad (Keypad Kode, Log Q-532), paling bawah di formulir
    barcode = f'899{RUN_TAG}000{len(results):03d}'
    for label, digits in (('Stok Minimum', '2'), ('Stok Saat Ini', '10'), ('Harga Beli Stok Saat Ini', '4000'), ('Harga Jual', '5000'), ('Barcode', barcode)):
        # Keypad harus benar-benar terbuka (tombol "Tutup keypad" ada); ketukan selagi halaman masih bergeser karena keypad
        # sebelumnya bisa mendarat di ruang kosong (menutup keypad) → diketuk sekali lagi setelah tenang
        for _attempt in range(2):
            tap(label, exact=False, scroll=True, where=lambda n, label=label: n['desc'].startswith(label))
            if wait_keypad(2):
                check_keypad_room(f'Tambah Produk ({label})', label)
                break
            time.sleep(1)
        else:
            raise Failed(f'keypad tidak terbuka setelah "{label}" diketuk dua kali')
        keypad(digits)
        tap_if_present(KEYPAD_CLOSE)
        time.sleep(0.8)
    tap('Simpan Produk', scroll=True)
    # Harga beli 4.000 < harga jual 5.000: tanpa konfirmasi; kembali ke Kelola Produk dan produknya bisa dicari
    tap_if_present('Simpan saja', wait=2)
    tap('Cari produk, nama atau barcode', wait=10)
    type_text(name)
    close_keyboard()
    find(name, exact=False, wait=6)
    return name


def flow_cancel_sale():
    """H: Batalkan transaksi tunai dari alur B lewat Riwayat → Detail: dialog dengan alasan yang diketik."""
    flow = 'H Batalkan Transaksi'
    number = last_sale['number']
    if not number:
        raise Failed('tidak ada nomor transaksi dari alur B')
    go_dashboard()
    tap('Lihat transaksi')
    # Dicari dengan nomor urut hari ini saja (mis. "0018", unik dalam periode Hari Ini): ketikan adb campuran huruf-angka-tanda
    # seperti "TRX-261203-0018" masuk kacau di keyboard HP (putaran 7–8), sedangkan angka saja masuk utuh
    type_into('Cari nama pelanggan atau nomor transaksi', number.rsplit('-', 1)[-1], flow)
    close_keyboard()
    # Baris transaksinya (bukan kolom cari yang juga berisi angka itu)
    tap('', exact=False, wait=8, where=lambda n: 'EditText' not in n['cls'] and (number in n['desc'] or number in n['text']))
    tap('Batalkan Transaksi', scroll=True)
    find('Batalkan Transaksi?', wait=6)
    # Huruf 1,3: pilihan alasan terakhir ada di bawah garis gulir dialog (uji ulang 04/12/2026), jadi digulir dulu
    tap('Lainnya', scroll=True)
    type_into('Tulis alasannya', 'Uji HP', flow)
    # Tombol konfirmasi dialog (bunyinya sama dengan tombol di halaman; yang di dialog paling bawah)
    tap_even_if_covered('Batalkan Transaksi', f'{flow}: tombol konfirmasi di dialog')
    if not has('Transaksi ini dibatalkan', wait=8):
        raise Failed('setelah konfirmasi tidak tampil "Transaksi ini dibatalkan"')
    return number


# Halaman berkolom teks untuk sapuan keyboard (alur I): nama + cara membukanya dari Dashboard
def _open_settings():
    tap('Pengaturan Toko', scroll=True)


def _open_edit_product():
    tap('Kelola Produk & Stok', scroll=True)
    tap(pick_product()['desc'])
    tap('Edit Produk')


def _open_adjust_stock():
    _open_edit_product()
    tap('Sesuaikan Stok', scroll=True)


def _open_add_product():
    tap('Kelola Produk & Stok', scroll=True)
    tap('Tambah Produk')


SWEEP_PAGES = [
    ('Pengaturan Toko', _open_settings),
    ('Edit Produk', _open_edit_product),
    ('Sesuaikan Stok', _open_adjust_stock),
    ('Tambah Produk', _open_add_product),
    ('Hutang', lambda: tap('Hutang', scroll=True)),
    ('Riwayat', lambda: tap('Lihat transaksi')),
]


def flow_keyboard_sweep():
    """I: di setiap halaman berkolom teks, setiap kolom diketuk: harus aktif dan terlihat di atas keyboard (kelas bug Q-459)."""
    report = []
    for page, open_page in SWEEP_PAGES:
        go_dashboard()
        try:
            open_page()
        except Failed as error:
            failures.append(f'GAGAL I sapuan keyboard: halaman {page} tidak terbuka ({error})')
            print(failures[-1], flush=True)
            continue
        seen = set()
        count = 0
        # Digulir sampai ujung halaman: berhenti bila isi layar tidak berubah lagi setelah digulir
        last_view = None
        swipes = 0
        while count < 12 and swipes < 15:
            nodes = screen()
            fresh = next((n for n in nodes if 'EditText' in n['cls'] and (n['desc'] or n['hint'] or n['text']) not in seen
                          and y_at(0.11) < n['xy'][1] < y_at(0.92)), None)
            if fresh is None:
                view = tuple((n['desc'], n['text'], n['xy']) for n in nodes)
                if view == last_view:
                    break
                last_view = view
                guard()
                adb('shell', 'input', 'swipe', MID_X, str(y_at(0.73)), MID_X, str(y_at(0.43)), '350')
                time.sleep(0.8)
                swipes += 1
                continue
            label = fresh['desc'] or fresh['hint'] or fresh['text']
            seen.add(label)
            count += 1
            guard()
            adb('shell', 'input', 'tap', str(fresh['xy'][0]), str(fresh['xy'][1]))
            time.sleep(1.2)
            focused = next((n for n in screen() if n['focused'] and 'EditText' in n['cls']), None)
            top = keyboard_top()
            if focused is None:
                failures.append(f'GAGAL I sapuan keyboard: {page} — kolom "{label}" tidak aktif setelah diketuk')
                print(failures[-1], flush=True)
            elif top is not None and field_bottom(focused) > top:
                failures.append(f'GAGAL I sapuan keyboard: {page} — kolom "{label}" tertutup keyboard (bingkai bawah y {field_bottom(focused)}, keyboard y {top})')
                print(failures[-1], flush=True)
            close_keyboard()
        report.append(f'{page} {count}')
    return 'kolom diperiksa: ' + ', '.join(report)


def _load_measure_lib():
    """Fungsi ukur frame dari hp-ukur-buka.py (dipakai ulang, tidak disalin)."""
    import importlib.util
    spec = importlib.util.spec_from_file_location('ukur', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hp-ukur-buka.py'))
    lib = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lib)
    lib.pkg = PKG
    return lib


def _is_product_card(node):
    stock = re.search(r'(\d[\d.]*) pcs', node['desc'])
    return 'Habis' not in node['desc'] and stock is not None and int(stock.group(1).replace('.', '')) >= 2


def _cart_with_item():
    tap('Catat Transaksi', scroll=True)
    add_to_cart(pick_product()['desc'])


def _open_debt_payment():
    """Pembayaran → Hutang dengan pelanggan terpilih. Tanpa pelanggan, lembar Pilih Pelanggan langsung terbuka: dipilih nama
    pertama di bawah keterangan "Menampilkan …"."""
    _cart_with_item()
    tap('Lihat Keranjang')
    tap('Lanjut Bayar')
    tap('Hutang')
    if not has('Menampilkan', wait=4):
        return
    nodes = screen()
    note_y = next(n['xy'][1] for n in nodes if 'Menampilkan' in (n['text'] + n['desc']))
    first_customer = min((n for n in nodes if n['desc'] and n['xy'][1] > note_y and 'Menampilkan' not in n['desc']), key=lambda n: n['xy'][1])
    tap(first_customer['desc'])


def _open_change_item():
    """Ubah Item (judul "Ubah Item · nama produk", Log Q-507): produk dimasukkan ke keranjang, lalu kartunya diketuk lagi.
    Label kartu berubah setelah masuk keranjang ("Di keranjang"), jadi dicari dari awalannya (nama produk)."""
    tap('Catat Transaksi', scroll=True)
    product_desc = pick_product()['desc']
    add_to_cart(product_desc)
    tap(product_desc.split(',')[0], exact=False)


_has_today_sale = False


def _ensure_today_sale():
    """Riwayat menampilkan periode hari ini: tanpa transaksi hari ini tidak ada baris untuk diukur (uji 10/12/2026 pagi),
    jadi catat satu transaksi tunai dulu, sekali saja."""
    global _has_today_sale
    if _has_today_sale:
        return
    tap('Lihat transaksi')
    if has('Belum ada transaksi', wait=3):
        go_dashboard()
        flow_cash_sale()
    _has_today_sale = True
    go_dashboard()


# Halaman yang diukur waktu bukanya (Log Q-204): nama, cara ke halaman asalnya dari Dashboard (None = Dashboard), lalu
# elemen yang diketuk untuk membuka halaman itu (label, tepat/awalan, gulir, syarat tambahan)
MEASURE_PAGES = [
    ('Catat Transaksi', None, ('Catat Transaksi', True, True, None)),
    ('Riwayat', None, ('Lihat transaksi', True, False, None)),
    ('Pesanan', None, ('Pesanan', True, True, None)),
    ('Kelola Produk', None, ('Kelola Produk & Stok', True, True, None)),
    ('Rencana Belanja', None, ('Rencana Belanja', True, True, None)),
    ('Hutang', None, ('Hutang', True, True, None)),
    ('Laporan', None, ('Laporan', True, True, None)),
    ('Loyalitas', None, ('Loyalitas', True, True, None)),
    ('Cadangkan & Pulihkan', None, (either('Cadangkan & Pulihkan'), True, True, None)),
    ('Pengaturan Toko', None, ('Pengaturan Toko', True, True, None)),
    ('Isi Jumlah', lambda: tap('Catat Transaksi', scroll=True), ('', False, True, _is_product_card)),
    ('Keranjang', _cart_with_item, ('Lihat Keranjang', True, False, None)),
    ('Pembayaran', lambda: (_cart_with_item(), tap('Lihat Keranjang')), ('Lanjut Bayar', True, False, None)),
    ('Tambah Produk', lambda: tap('Kelola Produk & Stok', scroll=True), ('Tambah Produk', True, False, None)),
    ('Edit Produk', lambda: (tap('Kelola Produk & Stok', scroll=True), tap(pick_product()['desc'])), ('Edit Produk', True, False, None)),
    ('Sesuaikan Stok', _open_edit_product, ('Sesuaikan Stok', True, True, None)),
    ('Detail Transaksi', lambda: (_ensure_today_sale(), tap('Lihat transaksi')), ('', False, True, lambda n: 'TRX-' in n['desc'])),
    ('Hutang Pelanggan', lambda: tap('Hutang', scroll=True), ('', False, True, lambda n: ', sisa hutang ' in n['desc'])),
]
MEASURE_ROUNDS = 7


def flow_measure_open():
    """Waktu buka halaman di HP (Log Q-204): jeda sentuh → awal animasi masuk halaman baru (= isi pertama halaman selesai
    dibuat), median dari MEASURE_ROUNDS kali, + frame terlewat selama animasi. Data uji besar (500 produk, 45 ribu transaksi)."""
    lib = _load_measure_lib()
    lines = []
    for page, prepare, (label, exact, scroll, where) in MEASURE_PAGES:
        if not is_chosen(page):
            continue
        delays, dropped_total = [], 0
        for _ in range(MEASURE_ROUNDS):
            go_dashboard()
            if prepare:
                prepare()
            node = find(label, exact=exact, scroll=scroll, where=where, tappable=True)
            guard()
            lib.reset()
            adb('shell', 'input', 'tap', str(node['xy'][0]), str(node['xy'][1]))
            time.sleep(3)
            rows = lib.frames()
            touch = next((i for i, r in enumerate(rows) if r['InputEventId']), None)
            if touch is None:
                continue
            delay, dropped = lib.after_input(rows, touch, True)
            if delay is not None:
                delays.append(delay)
                dropped_total += dropped
        if not delays:
            lines.append(f'{page}: tidak terukur')
            continue
        delays.sort()
        median = delays[len(delays) // 2]
        lines.append(f'{page}: median {median:.0f} ms (min {delays[0]:.0f}, maks {delays[-1]:.0f}, terlewat {dropped_total} frame / {len(delays)}×)')
        print('      ' + lines[-1], flush=True)
    return '; '.join(lines)


# Halaman yang difoto untuk pemeriksaan tampilan (ukuran huruf / layar): nama + cara membukanya dari Dashboard
PHOTO_PAGES = [
    ('dashboard', lambda: None),
    ('catat', lambda: tap('Catat Transaksi', scroll=True)),
    ('isi-jumlah', lambda: (tap('Catat Transaksi', scroll=True), tap(pick_product()['desc']))),
    ('keranjang', lambda: (_cart_with_item(), tap('Lihat Keranjang'))),
    ('ubah-item', _open_change_item),
    ('pembayaran', lambda: (_cart_with_item(), tap('Lihat Keranjang'), tap('Lanjut Bayar'))),
    # Pembayaran → Hutang: kolom Pelanggan (judul di garis tepi Modern, Log Q-510)
    ('pembayaran-hutang', _open_debt_payment),
    ('kelola', lambda: tap('Kelola Produk & Stok', scroll=True)),
    ('edit-produk', _open_edit_product),
    ('sesuaikan-stok', _open_adjust_stock),
    ('tambah-produk', _open_add_product),
    ('riwayat', lambda: tap('Lihat transaksi')),
    ('hutang', lambda: tap('Hutang', scroll=True)),
    ('laporan', lambda: tap('Laporan', scroll=True)),
    # Loyalitas Pelanggan: kolom cari + baris tautan (Log Q-499)
    ('loyalitas', lambda: tap('Loyalitas', scroll=True)),
    ('backup', lambda: tap(either('Cadangkan & Pulihkan'), scroll=True)),
    ('pengaturan', _open_settings),
]


def _overflowing(nodes):
    """Elemen yang melewati tepi kanan/kiri layar (tata letak melebar ke samping), selain daftar gulir mendatar."""
    return [n for n in nodes if n['size'][0] > 0 and (n['xy'][0] + n['size'][0] / 2 > SCREEN_W + 2 or n['xy'][0] - n['size'][0] / 2 < -2)
            and 'HorizontalScrollView' not in n['cls'] and (n['desc'] or n['text'])]


def flow_photos(folder, tag):
    """Foto setiap halaman utama (atas + setelah digulir ke bawah) untuk diperiksa; elemen yang melebar ke samping layar
    dilaporkan GAGAL otomatis."""
    os.makedirs(folder, exist_ok=True)
    count = 0
    for page, open_page in PHOTO_PAGES:
        if not is_chosen(page):
            continue
        go_dashboard()
        try:
            open_page()
        except Failed as error:
            failures.append(f'GAGAL foto {tag}: halaman {page} tidak terbuka ({error})')
            print(failures[-1], flush=True)
            # Layar saat gagal disimpan juga (dulu hanya pesan), supaya penyebabnya bisa diperiksa (05/12/2026)
            os.makedirs(FAIL_DIR, exist_ok=True)
            stem = os.path.join(FAIL_DIR, f'foto-{tag}-{page}')
            with open(stem + '.png', 'wb') as shot:
                shot.write(subprocess.run([ADB, '-s', SERIAL, 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
            with open(stem + '.txt', 'w', encoding='utf8') as dump:
                dump.write('\n'.join(f"{n['desc']!r} | {n['text']!r} | {n['cls']} | {n['xy']} {n['size']}" for n in screen()))
            continue
        time.sleep(1.2)
        for part in ('atas', 'bawah'):
            if part == 'bawah':
                for _ in range(3):
                    guard()
                    adb('shell', 'input', 'swipe', MID_X, str(y_at(0.73)), MID_X, str(y_at(0.38)), '350')
                    time.sleep(0.6)
            nodes = screen()
            wide = _overflowing(nodes)
            if wide:
                failures.append(f'GAGAL tampilan {tag} {page} ({part}): melebar ke samping layar: '
                                + ', '.join(repr((n['desc'] or n['text'])[:30]) for n in wide[:3]))
                print(failures[-1], flush=True)
            with open(os.path.join(folder, f'{tag}-{page}-{part}.png'), 'wb') as shot:
                shot.write(subprocess.run([ADB, '-s', SERIAL, 'exec-out', 'screencap', '-p'], capture_output=True, creationflags=NOWIN).stdout)
            count += 1
    return f'{count} foto di {folder}'


def checked_mode():
    """Mode tampilan yang terpilih di Pengaturan Toko (halaman ini harus sedang terbuka), atau '?'."""
    find('Klasik.', exact=False, scroll=True, wait=6)
    raw = adb('exec-out', 'uiautomator', 'dump', '/dev/tty')
    # Pilihan Tampilan berupa radio: yang terpilih ditandai checked="true" di elemen berlabel "Klasik. …" / "Modern. …"
    checked = re.search(r'content-desc="(Klasik|Modern)\.[^"]*"[^>]*checked="true"', raw)
    return checked.group(1) if checked else '?'


def current_mode():
    go_dashboard()
    tap('Pengaturan Toko', scroll=True)
    mode = checked_mode()
    go_dashboard()
    return mode


def switch_mode(target):
    go_dashboard()
    tap('Pengaturan Toko', scroll=True)
    tap(f'{target}.', exact=False, scroll=True)
    # Pesan "Tampilan diganti …" cepat hilang; yang pasti: pilihan radio sudah berpindah
    time.sleep(1)
    if checked_mode() != target:
        raise Failed(f'pilihan tampilan tidak berpindah ke {target}')
    go_dashboard()


# Kode keluar bila keadaan data HP tidak pasti setelah persiapan gagal: hp-malam.py berhenti total (tidak lanjut ke
# konfigurasi berikutnya, yang bisa salah memakai cadangan berisi data asli sebagai data uji)
EXIT_DATA_UNSURE = 3


def rescue_after_failed_setup(safety_before, error):
    """Pemulihan data uji gagal di tengah (temuan 04/12/2026: pesan "Data dipulihkan" tidak terbaca, padahal data sudah
    berganti). Bila sudah ada Cadangan pengaman baru, isinya = data asli pemilik → langsung dipulihkan, lalu uji berhenti."""
    print(f'Persiapan gagal ({error}); memeriksa apakah data asli perlu dikembalikan…', flush=True)
    try:
        launch()
        open_kept_list()
        safety_new = [c for c in kept_cards() if c.startswith('Cadangan pengaman') and c not in safety_before]
        if not safety_new:
            sys.exit(f'BERHENTI: persiapan gagal sebelum data diganti ({error}); data HP tidak berubah.')
        print(f'Mengembalikan data asli dari {safety_new[0]}…', flush=True)
        open_kept_list()
        restore(safety_new[0])
        launch()
    except Failed as rescue_error:
        print(f'GAGAL mengembalikan data asli otomatis ({rescue_error}). Pulihkan manual: Cadangkan & Pulihkan → cadangan di '
              f'HP ini → Cadangan pengaman terbaru yang berisi data toko asli.', flush=True)
        sys.exit(EXIT_DATA_UNSURE)
    print('Data asli dikembalikan; uji berhenti.', flush=True)
    sys.exit(EXIT_DATA_UNSURE)


# ── Jalankan ───────────────────────────────────────────────────────────────────────────────────────────────────────────

def main():
    if SERIAL not in adb('devices'):
        sys.exit('HP tidak tersambung (USB debugging mati atau kabel belum dipasang).')
    adb('logcat', '-b', 'crash', '-c')
    launch()
    start = time.time()

    # `--data-uji-di-hp`: pemilik memilih membiarkan data uji di HP (06/12/2026, Log Q-509: "biarkan saja data uji ini"), jadi
    # uji memakai data yang ada tanpa memulihkan apa pun di awal dan akhir. Hanya bila data pemilik memang TIDAK ada di HP
    # (Dashboard bernama "Toko Uji HP …"); bila bukan, uji berhenti supaya data pemilik tidak tercampur data uji
    original = None
    if 'data-uji-di-hp' in OPTIONS:
        if not has('Toko Uji HP', wait=15):
            print('BERHENTI: Dashboard tidak bernama "Toko Uji HP …", jadi HP mungkin berisi data pemilik (data HP tidak diubah).', flush=True)
            sys.exit(EXIT_DATA_UNSURE)
        print('Memakai data uji yang sudah ada di HP (tanpa memulihkan cadangan di awal dan akhir).', flush=True)
    else:
        # 1. Pulihkan satu cadangan di HP ini → aplikasi membuat Cadangan pengaman berisi data asli pemilik
        open_kept_list()
        cards_before = kept_cards()
        if not cards_before:
            sys.exit('Belum ada "cadangan di HP ini", jadi uji tidak dijalankan (data HP tidak diubah).')
        safety_before = {c for c in cards_before if c.startswith('Cadangan pengaman')}
        try:
            test_card = restore_test_data(cards_before)
        except Failed as error:
            rescue_after_failed_setup(safety_before, error)
        if not test_card:
            sys.exit('Tidak ada "cadangan di HP ini" yang berisi produk, jadi uji tidak dijalankan (data HP tidak diubah).')
        open_kept_list()
        safety_new = [c for c in kept_cards() if c.startswith('Cadangan pengaman') and c not in safety_before]
        if not safety_new:
            sys.exit('GAGAL: Cadangan pengaman baru tidak ditemukan; uji berhenti. Data HP sekarang = isi '
                     f'cadangan uji; data asli ada di Cadangan pengaman terbaru (pulihkan manual).')
        original = safety_new[0]
        print(f'Data asli pemilik tersimpan di: {original}', flush=True)
        # Isi kartu data asli dicocokkan sebelum uji jalan: bila berisi data uji, berarti HP sudah berisi data uji SEBELUM uji
        # dimulai (data pemilik tidak ada di HP), jadi uji berhenti tanpa mengubah apa pun lagi (temuan 06/12/2026)
        open_kept_list()
        original_summary = open_restore_dialog(original)
        tap('Batal')
        if is_test_data(original_summary):
            print(f'BERHENTI: data di HP sebelum uji sudah data uji ({original_summary[:120]}), bukan data pemilik. HP sekarang '
                  'berisi data uji; pulihkan data pemilik manual dari cadangan otomatis harian.', flush=True)
            sys.exit(EXIT_DATA_UNSURE)

    try:
        if 'A' in FLOWS:
            step('A Backup: lembar "Simpan cadangan ke" ditutup tombol Kembali HP', flow_backup_sheet)
        try:
            mode = current_mode()
        except Failed as error:
            failures.append(f'GAGAL membaca mode tampilan: {error}')
            mode = '?'
        modes = [mode] if IS_ONE_MODE or mode == '?' else [mode, 'Modern' if mode == 'Klasik' else 'Klasik']
        for index, name in enumerate(modes):
            active_mode['name'] = name
            if index:
                if not step(f'Ganti tampilan ke {name}', lambda: switch_mode(name)):
                    break
            # Data uji di HP: keranjang dikosongkan dulu di setiap mode (lihat clear_test_cart)
            if original is None:
                step(f'[{name}] Kosongkan keranjang data uji', clear_test_cart)
            if 'ukur' in OPTIONS:
                step(f'[{name}] Waktu buka halaman (median {MEASURE_ROUNDS}×)', flow_measure_open)
            if 'foto' in OPTIONS:
                tag = f"{OPTIONS.get('tag') or 'hp'}-{name.lower()}"
                step(f'[{name}] Foto halaman utama', lambda: flow_photos(OPTIONS['foto'], tag))
            if 'B' in FLOWS:
                step(f'[{name}] B Catat Transaksi Tunai', flow_cash_sale)
            if 'C' in FLOWS and step(f'[{name}] C Hutang + pelanggan baru diketik', flow_debt_sale_new_customer) and 'D' in FLOWS:
                step(f'[{name}] D Terima pembayaran hutang sampai lunas', flow_pay_debt)
            if 'E' in FLOWS:
                step(f'[{name}] E Sesuaikan Stok + Kembali HP menutup keypad', flow_adjust_stock)
            if 'F' in FLOWS:
                step(f'[{name}] F Kolom teks Pengaturan Toko', flow_text_field)
            if 'G' in FLOWS:
                step(f'[{name}] G Tambah Produk + kategori baru', flow_add_product)
            if 'H' in FLOWS and 'B' in FLOWS:
                step(f'[{name}] H Batalkan Transaksi dengan alasan diketik', flow_cancel_sale)
            if 'I' in FLOWS:
                step(f'[{name}] I Sapuan keyboard semua kolom teks', flow_keyboard_sweep)
        # Data uji dibiarkan (`--data-uji-di-hp`): tidak ada pemulihan yang mengembalikan pilihan tampilan, jadi tampilan
        # dikembalikan ke mode awal di sini
        if original is None and len(modes) > 1 and active_mode['name'] != modes[0]:
            step(f'Kembalikan tampilan ke {modes[0]}', lambda: switch_mode(modes[0]))
    except Exception as stop:  # noqa: BLE001 — apa pun yang menghentikan uji tetap dilaporkan, lalu data asli dikembalikan
        failures.append(f'BERHENTI: {stop}')
        print(failures[-1], flush=True)
    finally:
        # 3. Data asli dikembalikan, apa pun hasil uji di atas
        print('Mengembalikan data asli…' if original else 'Data uji di HP dibiarkan (--data-uji-di-hp).', flush=True)
        try:
            if original is None:
                raise StopIteration
            if not is_foreground():
                launch()
            open_kept_list()
            restore(original, expect_owner=True)
            results.append(f'OK    Data asli dipulihkan dari {original}')
            # Dibuka ulang sekali: saat dibuka, aplikasi mendaftarkan ulang tugas latar backup malam sesuai pengaturan asli.
            # Selama uji, data uji (sakelar backup otomatis mati) membatalkan tugas itu (Log Q-463)
            launch()
        except StopIteration:
            pass
        except Exception as error:  # noqa: BLE001
            failures.append(f'GAGAL mengembalikan data asli ({error}). Pulihkan manual: Cadangkan & Pulihkan → '
                            f'cadangan di HP ini → "{original}".')

    crash = adb('logcat', '-b', 'crash', '-d').strip()
    if crash:
        failures.append('GAGAL crash tercatat di logcat:\n' + crash[:1500])
    print(f'\n{len(results)} lolos, {len(failures)} gagal, {(time.time() - start) / 60:.0f} menit')
    for line in failures:
        print(line)
    if failures:
        print(f'Tangkapan layar & isi layar yang gagal: {FAIL_DIR}')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()

# Data uji kinerja dalam bentuk file cadangan .cuanku (pemilik 01/12/2026, Log Q-438, Q-439). File dipulihkan di HP lewat
# halaman Backup & Restore; aplikasi membuat cadangan pengaman otomatis sebelum memulihkan, jadi data sebelumnya bisa
# dikembalikan dari daftar "Atau pilih cadangan di HP ini" setelah uji selesai.
#
# Format file mengikuti app/src/domain/backup-kemas.ts (penanda, daftar isi JSON, berkas, CRC-32). Dasar selalu satu
# cadangan asli dari aplikasi (skema database versi yang sama).
#
# Perintah:
#   produk  <asli.cuanku> <keluaran.cuanku> [banyak=120] [bagian-berfoto=0.9] [hari-lalu=0]
#           Tambah produk toko kelontong + foto buatan ffmpeg (stok awal bertanggal `hari-lalu` hari sebelum hari ini).
#   bongkar <file.cuanku> <folder>
#           Pecah cadangan: <folder>/database.sqlite, <folder>/foto/*, <folder>/pengaturan.json.
#   kemas   <asli.cuanku> <folder> <keluaran.cuanku>
#           Satukan database + foto dari <folder> (mis. hasil simulasi "toko ramai 1 tahun" yang diambil dari HP) menjadi
#           cadangan; pengaturan dari <asli.cuanku>.
#
# Pakai: python -X utf8 tools/uji/data-uji-kinerja.py <perintah> …
import json, os, random, sqlite3, struct, subprocess, sys, tempfile, uuid, zlib
from datetime import datetime, timedelta, timezone

FFMPEG = 'ffmpeg'
FONT = 'C\\:/Windows/Fonts/arialbd.ttf'
MAGIC = b'CUANKU-BACKUP\n'
NOWIN = 0x08000000  # tanpa jendela terminal berkedip
STORE_NAME = 'Toko Uji Kinerja'

# Nama dasar × varian ukuran → nama produk unik yang terdengar nyata (kategori: nama kategori bawaan aplikasi)
BASES = {
    'Sembako': ['Beras Rojolele', 'Minyak Goreng Bimoli', 'Gula Pasir Gulaku', 'Tepung Terigu Segitiga', 'Telur Ayam Negeri', 'Garam Dapur Cap Kapal', 'Kecap Manis Bango', 'Saus Sambal ABC', 'Mie Instan Goreng', 'Mie Instan Soto', 'Susu Kental Manis', 'Kopi Bubuk Kapal Api', 'Teh Celup Sariwangi', 'Margarin Blue Band', 'Sarden Kaleng ABC'],
    'Minuman': ['Air Mineral Aqua', 'Teh Botol Sosro', 'Kopi Good Day', 'Susu UHT Ultra', 'Pocari Sweat', 'Fanta Stroberi', 'Coca-Cola', 'Teh Pucuk Harum', 'Floridina Jeruk', 'Yakult'],
    'Makanan Ringan': ['Chitato Sapi Panggang', 'Taro Net', 'Qtela Singkong', 'Biskuit Roma Kelapa', 'Wafer Tango Coklat', 'Oreo Vanila', 'Beng-Beng', 'Silverqueen', 'Kacang Garuda', 'Richeese Nabati'],
    'Rokok': ['Gudang Garam Filter', 'Sampoerna Mild', 'Djarum Super', 'Surya 16', 'Marlboro Merah'],
    'Kebutuhan Rumah': ['Sabun Lifebuoy', 'Pasta Gigi Pepsodent', 'Sampo Sunsilk', 'Deterjen Rinso', 'Sunlight Jeruk Nipis', 'Tisu Paseo', 'Obat Nyamuk Baygon', 'Pembalut Charm', 'Popok MamyPoko', 'Sabun Cuci Wings'],
}
SIZES = ['', ' 250 ml', ' 600 ml', ' 1 L', ' 75 g', ' 200 g', ' 1 kg', ' Isi 12', ' Sachet', ' Besar', ' Kecil', ' Refill']
COLORS = ['0xE53935', '0x1E88E5', '0x43A047', '0xFB8C00', '0x8E24AA', '0x00897B', '0x6D4C41', '0xF4511E', '0x3949AB', '0xC0CA33']


def read_backup(path):
    data = open(path, 'rb').read()
    assert data[:len(MAGIC)] == MAGIC, 'bukan file cadangan Cuanku'
    pos = len(MAGIC)
    (size,) = struct.unpack('>I', data[pos:pos + 4]); pos += 4
    manifest = json.loads(data[pos:pos + size]); pos += size
    (count,) = struct.unpack('>I', data[pos:pos + 4]); pos += 4
    entries = []
    for _ in range(count):
        (length,) = struct.unpack('>H', data[pos:pos + 2]); pos += 2
        name = data[pos:pos + length].decode(); pos += length
        (size,) = struct.unpack('>I', data[pos:pos + 4]); pos += 4
        entries.append((name, data[pos:pos + size])); pos += size
    (crc,) = struct.unpack('>I', data[pos:pos + 4])
    assert crc == zlib.crc32(data[:pos]) & 0xFFFFFFFF, 'CRC cadangan tidak cocok'
    return manifest, entries


def write_backup(path, manifest, entries):
    body = bytearray(MAGIC)
    raw = json.dumps(manifest, ensure_ascii=False, separators=(',', ':')).encode()
    body += struct.pack('>I', len(raw)) + raw + struct.pack('>I', len(entries))
    for name, data in entries:
        encoded = name.encode()
        body += struct.pack('>H', len(encoded)) + encoded + struct.pack('>I', len(data)) + data
    body += struct.pack('>I', zlib.crc32(body) & 0xFFFFFFFF)
    open(path, 'wb').write(bytes(body))


def make_photo(text, color, out):
    # Foto 512×512 WEBP seperti hasil kamera di aplikasi (foto produk dipotong persegi, maks 512 px, WEBP); diberi bintik
    # supaya ukurannya mirip foto sungguhan (±15–30 KB), bukan gambar polos beberapa ratus byte
    label = text.replace("'", '').replace(':', ' ')
    vf = (f"noise=alls=12:allf=t,drawbox=x=40:y=150:w=432:h=212:color=white@0.85:t=fill,"
          f"drawtext=fontfile='{FONT}':text='{label}':fontcolor=black:fontsize=34:x=(w-text_w)/2:y=(h-text_h)/2")
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-f', 'lavfi', '-i', f'color=c={color}:s=512x512', '-vf', vf, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '70', out], check=True, creationflags=NOWIN)


def test_settings(entries):
    settings = json.loads(dict(entries).get('pengaturan.json', b'{}'))
    settings['printer.kertas'] = '58'
    # Tidak ikut dari cadangan asli: QRIS contoh (sudah dihapus dari aplikasi, Log Q-410) dan backup otomatis (data uji tidak
    # perlu dicadangkan tiap malam / diunggah ke Google Drive)
    for key in ('setting.qris', 'setting.cadangan-otomatis'):
        settings.pop(key, None)
    # Nama toko di HP = penanda bahwa data uji sedang terpasang (judul Dashboard, Log Q-433)
    settings['setting.nota'] = json.dumps({'name': STORE_NAME, 'footer': 'Terima kasih telah berbelanja', 'showSavings': True})
    return json.dumps(settings, separators=(',', ':')).encode()


def pack(manifest, db_path, photos, entries, target):
    # photos: [(nama file, isi)] = semua foto yang dirujuk database
    db = sqlite3.connect(db_path)
    db.execute('VACUUM')
    counts = {
        'products': db.execute('SELECT COUNT(*) FROM products WHERE archived_at IS NULL').fetchone()[0],
        'transactions': db.execute('SELECT COUNT(*) FROM transactions').fetchone()[0],
        'customers': db.execute('SELECT COUNT(*) FROM customers').fetchone()[0],
    }
    db.close()
    raw = bytearray(open(db_path, 'rb').read())
    # Penanda mode di kepala file (byte 18–19): database dari HP memakai WAL (Log Q-439); salinan cadangan disimpan bermode
    # biasa seperti yang dibuat aplikasi, supaya bisa dibuka di memori oleh versi aplikasi mana pun
    raw[18:20] = b''
    out = [('database.sqlite', bytes(raw)), ('pengaturan.json', test_settings(entries))]
    out += [(name, data) for name, data in entries if name == 'catatan-kesalahan.json']
    out += [(f'foto/{name}', data) for name, data in photos]
    manifest = dict(manifest)
    manifest.update({
        'createdAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z'),
        'kind': 'manual',
        'storeName': STORE_NAME,
        'photos': [{'name': name, 'bytes': len(data)} for name, data in photos],
        'counts': counts,
    })
    write_backup(target, manifest, out)
    return counts


def command_products(source, target, total=120, photo_share=0.9, days_back=0):
    random.seed(1)
    manifest, entries = read_backup(source)
    work = tempfile.mkdtemp()
    db_path = os.path.join(work, 'database.sqlite')
    open(db_path, 'wb').write(dict(entries)['database.sqlite'])
    db = sqlite3.connect(db_path)
    device_id = manifest['deviceId']
    categories = dict(db.execute('SELECT name, id FROM categories WHERE archived_at IS NULL'))
    taken = {row[0] for row in db.execute('SELECT name_key FROM products WHERE archived_at IS NULL')}
    existing = db.execute('SELECT COUNT(*) FROM products WHERE archived_at IS NULL').fetchone()[0]
    # Alamat foto seperti yang disimpan aplikasi; saat dipulihkan aplikasi memindahkannya ke folder foto HP tujuan
    photo_prefix = next((row[0].rsplit('/', 1)[0] + '/' for row in db.execute('SELECT photo_uri FROM products WHERE photo_uri IS NOT NULL')), 'file:///data/user/0/id.cuanku.pos/files/foto/')
    created = (datetime.now(timezone.utc) - timedelta(days=days_back)).strftime('%Y-%m-%dT07:00:00.000Z')
    photos = []
    names = [(cat, base + size) for size in SIZES for cat, bases in BASES.items() for base in bases]
    added = 0
    for cat, name in names:
        if added >= total - existing:
            break
        key = ' '.join(name.split()).lower()
        if key in taken or cat not in categories:
            continue
        taken.add(key)
        product_id = str(uuid.uuid4())
        is_weight = cat == 'Sembako' and name.startswith(('Beras', 'Gula', 'Telur', 'Tepung'))
        price = random.randrange(20, 400) * 500
        cost = int(price * 0.85)
        # Sebagian produk stoknya menipis / habis supaya tanda stok di daftar ikut tergambar
        roll = random.random()
        if is_weight:
            stock, minimum = (0 if roll < 0.05 else random.randrange(1, 40) * 500), 5000
            value = stock * cost
        else:
            stock, minimum = (0 if roll < 0.05 else random.randrange(1, 60)), 6
            value = stock * cost * 1000
        photo_uri = None
        if random.random() < photo_share:
            photo_name = f'{uuid.uuid4()}.webp'
            photo_file = os.path.join(work, photo_name)
            make_photo(name, COLORS[added % len(COLORS)], photo_file)
            photos.append((photo_name, open(photo_file, 'rb').read()))
            photo_uri = photo_prefix + photo_name
        db.execute(
            'INSERT INTO products (id, name, name_key, category_id, unit_type, base_price, min_stock_qty, barcode, photo_uri, stock_qty, inventory_value, last_purchase_price, archived_at, created_at, updated_at, device_id) '
            'VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?, ?)',
            [product_id, name, key, categories[cat], 'WEIGHT' if is_weight else 'PCS', price, minimum, photo_uri, stock, value, cost if stock else None, created, created, device_id],
        )
        # Sebagian produk pcs punya harga paket (lebih murah per pcs bila beli banyak)
        if not is_weight and random.random() < 0.3:
            size = random.choice([3, 5, 10, 12])
            db.execute('INSERT INTO price_packages (id, product_id, size_qty, price, archived_at, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)',
                       [str(uuid.uuid4()), product_id, size, int(price * size * 0.92) // 500 * 500, created, created, device_id])
        # Riwayat stok awal, sama seperti produk baru yang dibuat di aplikasi (aturan "tabel riwayat mengisi saldo awal")
        if stock:
            db.execute(
                'INSERT INTO stock_adjustments (id, product_id, direction, reason, qty, total_cost, unit_cost, value_delta, stock_before, stock_after, value_before, value_after, last_price_before, last_price_after, note, source, shopping_item_id, cash_out_date, status, created_at, updated_at, device_id, cash_account) '
                "VALUES (?, ?, 'ADD', 'STOK_AWAL', ?, NULL, ?, ?, 0, ?, 0, ?, NULL, ?, NULL, 'PRODUK_BARU', NULL, NULL, 'VALID', ?, ?, ?, 'TUNAI')",
                [str(uuid.uuid4()), product_id, stock, cost, value, stock, value, cost, created, created, device_id],
            )
        added += 1
    db.commit()
    db.close()
    kept = [(name.split('/', 1)[1], data) for name, data in entries if name.startswith('foto/')]
    counts = pack(manifest, db_path, kept + photos, entries, target)
    sizes = [len(data) for _, data in photos]
    print(f'{added} produk uji ditambah ({len(photos)} berfoto), total {counts["products"]}; foto rata-rata {sum(sizes) // max(len(sizes), 1) // 1024} KB; file {os.path.getsize(target) // 1024} KB → {target}')


def command_unpack(source, folder):
    _, entries = read_backup(source)
    os.makedirs(os.path.join(folder, 'foto'), exist_ok=True)
    for name, data in entries:
        open(os.path.join(folder, name), 'wb').write(data)
    print(f'{len(entries)} berkas → {folder}')


def command_pack(source, folder, target):
    manifest, entries = read_backup(source)
    db_path = os.path.join(tempfile.mkdtemp(), 'database.sqlite')
    open(db_path, 'wb').write(open(os.path.join(folder, 'database.sqlite'), 'rb').read())
    db = sqlite3.connect(db_path)
    used = {row[0].rsplit('/', 1)[1] for row in db.execute('SELECT photo_uri FROM products WHERE photo_uri IS NOT NULL')}
    assert db.execute('PRAGMA integrity_check').fetchone()[0] == 'ok', 'database rusak'
    db.close()
    photo_dir = os.path.join(folder, 'foto')
    photos = [(name, open(os.path.join(photo_dir, name), 'rb').read()) for name in sorted(os.listdir(photo_dir)) if name in used]
    missing = used - {name for name, _ in photos}
    assert not missing, f'{len(missing)} foto yang dirujuk tidak ada'
    counts = pack(manifest, db_path, photos, entries, target)
    print(f'{counts}; {len(photos)} foto; file {os.path.getsize(target) // 1024} KB → {target}')


if __name__ == '__main__':
    command, args = sys.argv[1], sys.argv[2:]
    if command == 'produk':
        command_products(args[0], args[1], *(int(args[2]),) if len(args) > 2 else (), *(float(args[3]),) if len(args) > 3 else (), *(int(args[4]),) if len(args) > 4 else ())
    elif command == 'bongkar':
        command_unpack(*args)
    elif command == 'kemas':
        command_pack(*args)
    else:
        sys.exit(f'Perintah tidak dikenal: {command}')

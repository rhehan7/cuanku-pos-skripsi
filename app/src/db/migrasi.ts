/**
 * Skema database HP (SQLite): daftar migrasi bernomor, dijalankan berurutan oleh `migrateDatabase` (database.ts) lewat
 * PRAGMA user_version. Migrasi yang sudah pernah jalan di HP mana pun TIDAK diubah lagi; setiap perubahan skema = elemen
 * baru di akhir daftar (pemilik 02/11/2026). Dipisah dari database.ts saat refactor 11/12/2026 tanpa mengubah isinya.
 */
import * as Crypto from 'expo-crypto';
import type * as SQLite from 'expo-sqlite';

import { DEFAULT_CATEGORIES, nameKey } from '@/domain/produk-baru';
import { installationId } from '@/sync/perangkat';

export const MIGRATIONS: ((db: SQLite.SQLiteDatabase) => void)[] = [
  // 1 (29/10/2026): kategori + produk (Fitur 1, P-04)
  (db) => {
    db.execSync(`
      CREATE TABLE categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE TABLE products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_key TEXT NOT NULL,
        category_id TEXT NOT NULL REFERENCES categories(id),
        unit_type TEXT NOT NULL CHECK (unit_type IN ('PCS', 'WEIGHT')),
        base_price INTEGER NOT NULL CHECK (base_price > 0),
        min_stock_qty INTEGER NOT NULL CHECK (min_stock_qty >= 0),
        barcode TEXT,
        photo_uri TEXT,
        stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
        inventory_value INTEGER NOT NULL DEFAULT 0,
        last_purchase_price INTEGER,
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      -- Nama dan barcode unik di antara produk yang belum diarsip (§1.4)
      CREATE UNIQUE INDEX products_name_key ON products(name_key) WHERE archived_at IS NULL;
      CREATE UNIQUE INDEX products_barcode ON products(barcode) WHERE archived_at IS NULL AND barcode IS NOT NULL;
    `);
    const now = new Date().toISOString();
    for (const name of DEFAULT_CATEGORIES) {
      db.runSync('INSERT INTO categories (id, name, name_key, created_at, updated_at, device_id) VALUES (?, ?, ?, ?, ?, ?)', [
        Crypto.randomUUID(),
        name,
        nameKey(name),
        now,
        now,
        installationId(),
      ]);
    }
  },
  // 2 (30/10/2026): kategori bisa dihapus = diarsip (P-12, Log Q-37), seperti produk. Nama unik hanya di antara kategori
  // aktif, supaya nama kategori yang dihapus boleh dipakai lagi. Batasan UNIQUE kolom tidak bisa diubah dengan ALTER
  // TABLE, jadi tabel dibuat ulang lewat langkah resmi SQLite (sqlite.org/lang_altertable.html "Making Other Kinds Of
  // Table Schema Changes"): buat baru → salin → hapus lama → ganti nama; foreign key dimatikan selama migrasi (getDb).
  (db) => {
    db.execSync(`
      CREATE TABLE categories_new (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_key TEXT NOT NULL,
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      INSERT INTO categories_new (id, name, name_key, created_at, updated_at, device_id)
        SELECT id, name, name_key, created_at, updated_at, device_id FROM categories;
      DROP TABLE categories;
      ALTER TABLE categories_new RENAME TO categories;
      CREATE UNIQUE INDEX categories_name_key ON categories(name_key) WHERE archived_at IS NULL;
    `);
  },
  // 3 (01/11/2026): harga paket produk (P-05, §1.5; model data F `price_packages`). Ukuran dalam pcs / gram, harga Rupiah.
  // Paket yang dihapus diarsip (siap sinkronisasi); satu ukuran hanya boleh satu paket aktif per produk.
  (db) => {
    db.execSync(`
      CREATE TABLE price_packages (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id),
        size_qty INTEGER NOT NULL CHECK (size_qty > 0),
        price INTEGER NOT NULL CHECK (price > 0),
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE UNIQUE INDEX price_packages_size ON price_packages(product_id, size_qty) WHERE archived_at IS NULL;
    `);
  },
  /*
   * 4 (03/11/2026): riwayat Sesuaikan Stok (§1.8; model data F `stock_adjustments`). Hanya ditambah, tidak pernah diubah
   * isinya (siap sinkronisasi); pembatalan nanti = status DIBATALKAN. Stok, nilai (mili-rupiah), dan Harga Beli Terakhir
   * sebelum/sesudah disimpan supaya Harga Modal bisa dihitung mundur saat Batalkan Pencatatan Barang Masuk. `cash_out_date`
   * = tanggal Uang Keluar (khusus Barang Masuk, untuk Laporan Arus Kas).
   *
   * Data lama (aturan pemilik 02/11/2026, Log Q-71 (g)): produk yang sudah punya stok mendapat satu catatan "Stok awal"
   * (STOK_AWAL, sumber PRODUK_BARU, tanpa Uang Keluar) bertanggal pembuatan produknya, supaya stok produk = jumlah
   * riwayatnya. Produk lain belum pernah punya jalan mengubah stok, jadi stoknya pasti dari Stok Saat Ini saat dibuat.
   */
  (db) => {
    db.execSync(`
      CREATE TABLE stock_adjustments (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id),
        direction TEXT NOT NULL CHECK (direction IN ('ADD', 'SUB')),
        reason TEXT NOT NULL CHECK (reason IN ('STOK_AWAL', 'BARANG_MASUK', 'PEMBERIAN_SAMPEL', 'KOREKSI_STOK', 'LAINNYA', 'BARANG_RUSAK', 'BARANG_HILANG')),
        qty INTEGER NOT NULL CHECK (qty > 0),
        total_cost INTEGER,
        unit_cost INTEGER,
        value_delta INTEGER NOT NULL,
        stock_before INTEGER NOT NULL,
        stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
        value_before INTEGER NOT NULL,
        value_after INTEGER NOT NULL,
        last_price_before INTEGER,
        last_price_after INTEGER,
        note TEXT,
        source TEXT NOT NULL CHECK (source IN ('PRODUK_BARU', 'MANUAL', 'RIWAYAT_BELANJA')),
        shopping_item_id TEXT,
        cash_out_date TEXT,
        status TEXT NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'DIBATALKAN')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE INDEX stock_adjustments_product ON stock_adjustments(product_id, created_at);
    `);
    const stocked = db.getAllSync<{ id: string; stock_qty: number; inventory_value: number; last_purchase_price: number | null; created_at: string; device_id: string }>(
      'SELECT id, stock_qty, inventory_value, last_purchase_price, created_at, device_id FROM products WHERE stock_qty > 0',
    );
    for (const product of stocked) {
      db.runSync(
        `INSERT INTO stock_adjustments (id, product_id, direction, reason, qty, unit_cost, value_delta, stock_before, stock_after,
                                        value_before, value_after, last_price_before, last_price_after, source, created_at, updated_at, device_id)
         VALUES (?, ?, 'ADD', 'STOK_AWAL', ?, ?, ?, 0, ?, 0, ?, NULL, ?, 'PRODUK_BARU', ?, ?, ?)`,
        [Crypto.randomUUID(), product.id, product.stock_qty, product.last_purchase_price, product.inventory_value, product.stock_qty, product.inventory_value, product.last_purchase_price, product.created_at, product.created_at, product.device_id],
      );
    }
  },
  /*
   * 5 (08/11/2026): Data Pelanggan (§2.4; model data F `customers`), dipakai Pilih Pelanggan (T-06), Hutang, Loyalitas.
   * Tabel baru saja, data lama tidak tersentuh. Nama distandarkan, unik tanpa membedakan huruf besar/kecil di antara
   * pelanggan aktif; `archived_at` disiapkan karena data yang dihapus user diarsip, bukan dihapus (siap sinkronisasi).
   */
  (db) => {
    db.execSync(`
      CREATE TABLE customers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        name_key TEXT NOT NULL,
        phone TEXT,
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE UNIQUE INDEX customers_name_key ON customers(name_key) WHERE archived_at IS NULL;
    `);
  },
  /*
   * 6 (08/11/2026): Transaksi penjualan (T-09; Fitur 2 §2.6–§2.7, model data F `transactions`, `transaction_items`,
   * `debt_payments`). Tabel baru saja, data lama tidak tersentuh.
   * - Angka dikunci saat disimpan (harga per item, HPP, keuntungan, pengaturan pembulatan), jadi transaksi lama tidak
   *   berubah walau harga/pengaturan diganti. Uang rupiah bulat.
   * - Pembatalan nanti = status DIBATALKAN (bukan dihapus); pembayaran hutang = baris baru di debt_payments (DP saat
   *   simpan, cicilan dari Hutang Pelanggan), sisa hutang dihitung dari Total − pembayaran sah (siap sinkronisasi).
   * - `number` (TRX-YYMMDD-NNNN) unik (Log Q-101); terpisah dari ID. Bila kelak beberapa HP mencatat (sinkronisasi pilihan
   *   C), nomor perlu kode HP: itu migrasi baru.
   * - `actor` = siapa yang mencatat (Log Q-101); null = pemilik, karena PIN/akun kasir belum ada.
   * - Indeks: nomor (unik, pencarian Riwayat), tanggal (Laporan, Riwayat), pelanggan + status bayar (Hutang Pelanggan,
   *   Hutang sebelumnya), produk per item (laporan per produk / Wawasan).
   */
  (db) => {
    db.execSync(`
      CREATE TABLE transactions (
        id TEXT PRIMARY KEY,
        number TEXT NOT NULL,
        customer_id TEXT REFERENCES customers(id),
        status TEXT NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'DIBATALKAN')),
        cancel_reason TEXT,
        cancelled_at TEXT,
        payment_method TEXT NOT NULL CHECK (payment_method IN ('TUNAI', 'QRIS', 'HUTANG')),
        rounding_mode TEXT NOT NULL CHECK (rounding_mode IN ('MATI', 'ITEM', 'TOTAL')),
        rounding_direction TEXT NOT NULL CHECK (rounding_direction IN ('ATAS', 'TERDEKAT')),
        subtotal INTEGER NOT NULL,
        extra_discount INTEGER NOT NULL DEFAULT 0 CHECK (extra_discount >= 0),
        total_rounding INTEGER NOT NULL DEFAULT 0,
        total INTEGER NOT NULL CHECK (total >= 0),
        discount INTEGER NOT NULL DEFAULT 0,
        cash_received INTEGER,
        change_amount INTEGER CHECK (change_amount IS NULL OR change_amount >= 0),
        mdr_fee INTEGER NOT NULL DEFAULT 0 CHECK (mdr_fee >= 0),
        total_hpp INTEGER NOT NULL,
        profit INTEGER NOT NULL,
        payment_status TEXT NOT NULL CHECK (payment_status IN ('LUNAS', 'BELUM_LUNAS')),
        paid_off_at TEXT,
        actor TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL,
        -- Hutang wajib bernama (§2.4)
        CHECK (payment_method <> 'HUTANG' OR customer_id IS NOT NULL)
      );
      CREATE UNIQUE INDEX transactions_number ON transactions(number);
      CREATE INDEX transactions_created ON transactions(created_at);
      CREATE INDEX transactions_customer ON transactions(customer_id, payment_status);
      CREATE TABLE transaction_items (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES transactions(id),
        position INTEGER NOT NULL,
        product_id TEXT NOT NULL REFERENCES products(id),
        product_name TEXT NOT NULL,
        unit_type TEXT NOT NULL CHECK (unit_type IN ('PCS', 'WEIGHT')),
        qty INTEGER NOT NULL CHECK (qty > 0),
        calc_method TEXT NOT NULL CHECK (calc_method IN ('SISA_ECERAN', 'GROSIR_SEMUA')),
        is_custom_price INTEGER NOT NULL DEFAULT 0 CHECK (is_custom_price IN (0, 1)),
        normal_price INTEGER NOT NULL,
        calc_price INTEGER NOT NULL,
        final_price INTEGER NOT NULL,
        item_discount INTEGER NOT NULL DEFAULT 0,
        rounding_diff INTEGER NOT NULL DEFAULT 0,
        hpp INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE INDEX transaction_items_transaction ON transaction_items(transaction_id, position);
      CREATE INDEX transaction_items_product ON transaction_items(product_id);
      CREATE TABLE debt_payments (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES transactions(id),
        paid_at TEXT NOT NULL,
        amount INTEGER NOT NULL CHECK (amount > 0),
        method TEXT NOT NULL CHECK (method IN ('TUNAI', 'QRIS')),
        mdr_fee INTEGER NOT NULL DEFAULT 0 CHECK (mdr_fee >= 0),
        kind TEXT NOT NULL CHECK (kind IN ('DP', 'CICILAN')),
        status TEXT NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'DIBATALKAN')),
        cancelled_at TEXT,
        actor TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE INDEX debt_payments_transaction ON debt_payments(transaction_id);
    `);
  },
  /*
   * 7 (09/11/2026): riwayat Edit Transaksi (T-14, Fitur 2 §2.10, Log Q-174). Setiap simpan edit menambah satu baris
   * (tidak pernah diubah/dihapus, siap sinkronisasi): total sebelum → sesudah, daftar perubahan (JSON, sama dengan dialog
   * konfirmasi), dan isi transaksi sebelum/sesudah (JSON) sebagai jejak lengkap. Item transaksinya sendiri diganti isi
   * baru, jadi jejak lama hanya ada di sini. Tabel baru saja, data lama tidak tersentuh. `actor` null = pemilik.
   */
  (db) => {
    db.execSync(`
      CREATE TABLE transaction_edits (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES transactions(id),
        edited_at TEXT NOT NULL,
        total_before INTEGER NOT NULL,
        total_after INTEGER NOT NULL,
        changes TEXT NOT NULL,
        before_json TEXT NOT NULL,
        after_json TEXT NOT NULL,
        actor TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE INDEX transaction_edits_transaction ON transaction_edits(transaction_id, edited_at);
    `);
  },
  /*
   * 8 (10/11/2026): catatan kas Laporan (L-07, Fitur 3 §3.6, Log Q-194, Q-196): Catat Pengeluaran, Catat Pemasukan, dan
   * Pindah Uang antarakun dalam satu tabel. `entry_date` = tanggal yang dipilih user (awal hari, jam HP), bukan waktu
   * simpan. Salah catat → status DIBATALKAN (baris tetap ada, siap sinkronisasi). Kategori null hanya untuk Pindah Uang,
   * `to_account` hanya untuk Pindah Uang dan selalu akun yang lain. Tabel baru saja, data lama tidak tersentuh.
   */
  (db) => {
    db.execSync(`
      CREATE TABLE cash_entries (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('PENGELUARAN', 'PEMASUKAN', 'PINDAH')),
        category TEXT,
        account TEXT NOT NULL CHECK (account IN ('TUNAI', 'QRIS')),
        to_account TEXT CHECK (to_account IN ('TUNAI', 'QRIS')),
        amount INTEGER NOT NULL CHECK (amount > 0),
        entry_date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'VALID' CHECK (status IN ('VALID', 'DIBATALKAN')),
        cancelled_at TEXT,
        actor TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL,
        CHECK ((kind = 'PINDAH') = (category IS NULL)),
        CHECK ((kind = 'PINDAH') = (to_account IS NOT NULL AND to_account <> account))
      );
      CREATE INDEX cash_entries_date ON cash_entries(entry_date);
    `);
  },
  /*
   * 9 (10/11/2026): riwayat Batalkan Pencatatan Barang Masuk (Laporan → Rincian Pembelian, §3.5, Log Q-94 B, Q-197 h).
   * Barang Masuk-nya sendiri hanya diberi status DIBATALKAN (Uang Keluar hilang); keadaan produk sebelum/sesudah dan nilai
   * yang dibalik dicatat di tabel baru ini (hanya ditambah, satu baris per Barang Masuk), termasuk selisih untuk
   * Penyesuaian Persediaan bila sudah ada penjualan sesudahnya. Tabel stock_adjustments tidak diubah bentuknya.
   */
  (db) => {
    db.execSync(`
      CREATE TABLE purchase_cancellations (
        id TEXT PRIMARY KEY,
        adjustment_id TEXT NOT NULL REFERENCES stock_adjustments(id),
        product_id TEXT NOT NULL REFERENCES products(id),
        qty INTEGER NOT NULL CHECK (qty > 0),
        stock_before INTEGER NOT NULL,
        stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
        value_before INTEGER NOT NULL,
        value_after INTEGER NOT NULL,
        value_reversed INTEGER NOT NULL,
        last_price_before INTEGER,
        last_price_after INTEGER,
        actor TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE UNIQUE INDEX purchase_cancellations_adjustment ON purchase_cancellations(adjustment_id);
      CREATE INDEX purchase_cancellations_created ON purchase_cancellations(created_at);
    `);
  },
  /*
   * 10 (12/11/2026): Rencana Belanja, Sedang Belanja, Riwayat Belanja (Fitur 4, model data F; Log Q-206–Q-209, Q-219).
   * Tabel baru saja, data lama tidak tersentuh. Aturan dijaga database:
   * - Rencana: satu baris aktif per produk (indeks unik sebagian `archived_at IS NULL`); dihapus/mulai belanja = diarsip.
   * - Sedang Belanja paling banyak satu (indeks unik sebagian pada status SEDANG).
   * - Item belanja: Target > 0, Didapat ≥ 0, Total Biaya ≥ 0 atau kosong; `not_obtained` = [Tidak dapat] (Q-208).
   * "Sudah masuk stok" TIDAK disimpan di sini: dihitung dari stock_adjustments.shopping_item_id yang masih Valid (sudah
   * ada sejak migrasi 4), jadi pembatalan Barang Masuk dari Laporan otomatis membuat item tertunda lagi (satu sumber).
   */
  (db) => {
    db.execSync(`
      CREATE TABLE shopping_plan_items (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES products(id),
        target_qty INTEGER NOT NULL CHECK (target_qty > 0),
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE UNIQUE INDEX shopping_plan_items_active ON shopping_plan_items(product_id) WHERE archived_at IS NULL;
      CREATE TABLE shopping_sessions (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK (status IN ('SEDANG', 'SELESAI', 'DIBATALKAN')),
        started_at TEXT NOT NULL,
        finished_at TEXT,
        actor TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL,
        CHECK ((status = 'SEDANG') = (finished_at IS NULL))
      );
      CREATE UNIQUE INDEX shopping_sessions_one_active ON shopping_sessions(status) WHERE status = 'SEDANG';
      CREATE TABLE shopping_items (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES shopping_sessions(id),
        product_id TEXT NOT NULL REFERENCES products(id),
        position INTEGER NOT NULL,
        target_qty INTEGER NOT NULL CHECK (target_qty > 0),
        obtained_qty INTEGER NOT NULL CHECK (obtained_qty >= 0),
        obtained_is_manual INTEGER NOT NULL DEFAULT 0 CHECK (obtained_is_manual IN (0, 1)),
        total_cost INTEGER CHECK (total_cost IS NULL OR total_cost >= 0),
        cost_is_manual INTEGER NOT NULL DEFAULT 0 CHECK (cost_is_manual IN (0, 1)),
        last_price_snapshot INTEGER,
        not_obtained INTEGER NOT NULL DEFAULT 0 CHECK (not_obtained IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE INDEX shopping_items_session ON shopping_items(session_id, position);
      CREATE INDEX shopping_items_product ON shopping_items(product_id);
      CREATE INDEX stock_adjustments_shopping_item ON stock_adjustments(shopping_item_id);
    `);
  },
  /*
   * 11 (12/11/2026): periode Loyalitas (Fitur 5 §5.2, §5.4, Log Q-210–Q-212). Tanggal sebagai tanggal-hari "YYYY-MM-DD"
   * (waktu lokal HP, sama dengan tanggal transaksi di Laporan), keduanya termasuk. Aturan tanggal (mulai sebelum selesai)
   * dijaga database; tidak bertabrakan dan berurutan tanpa celah dicek di kode (`domain/loyalitas-periode.ts`) di dalam
   * transaksi yang sama dengan penyimpanannya. Periode tidak dihapus (`archived_at` disiapkan untuk sinkronisasi).
   * Tabel baru saja, data lama tidak tersentuh; metrik pelanggan dihitung dari transaksi (tidak disimpan).
   */
  (db) => {
    db.execSync(`
      CREATE TABLE loyalty_periods (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL CHECK (length(trim(name)) > 0),
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        archived_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL,
        CHECK (start_date < end_date)
      );
      CREATE INDEX loyalty_periods_start ON loyalty_periods(start_date);
    `);
  },
  /*
   * 12 (12/11/2026): Perkiraan Harga Beli di Rencana Belanja (pemilik, Log Q-225), Rupiah per pcs / per kg, hanya untuk
   * Estimasi Biaya produk yang belum punya Harga Beli Terakhir. Kolom baru boleh kosong, jadi baris Rencana lama tetap
   * sah tanpa diisi (estimasinya tetap "—" seperti sebelumnya).
   */
  (db) => {
    db.execSync(`ALTER TABLE shopping_plan_items ADD COLUMN estimated_price INTEGER CHECK (estimated_price IS NULL OR estimated_price > 0);`);
  },
  /*
   * 13 (17/11/2026): Tempat belanja satu kegiatan (pratinjau Log Q-230), diisi bebas saat Mulai Belanja, mis. "Pasar
   * Induk"; menjadi judul kelompok di Riwayat Belanja. Kolom baru boleh kosong (kegiatan lama = tanpa tempat, judulnya
   * tetap "Belanja 5 Okt 2026"); bila pemilik menolak usulan ini, kolom dibiarkan kosong (tidak merusak data lama).
   */
  (db) => {
    db.execSync(`ALTER TABLE shopping_sessions ADD COLUMN place TEXT CHECK (place IS NULL OR length(place) BETWEEN 1 AND 40);`);
  },
  /*
   * 14 (17/11/2026): beberapa belanja boleh berjalan bersamaan (pemilik, Log Q-237), mis. pesanan ke sales yang datang
   * beberapa hari lagi sambil tetap belanja ke pasar. Hanya indeks "paling banyak satu belanja berjalan" yang dilepas;
   * data tidak berubah (belanja berjalan yang sudah ada tetap satu kelompok). Satu produk tetap hanya di satu kelompok
   * berjalan: dijaga kode (`addToShoppingProblem`), karena produk pindah dari Rencana saat dibawa ke kelompok.
   */
  (db) => {
    db.execSync('DROP INDEX IF EXISTS shopping_sessions_one_active;');
  },
  /*
   * 15 (19/11/2026): Pesanan lewat WhatsApp (pemilik, Log Q-285, Q-294): isi keranjang yang disimpan atas nama pelanggan,
   * belum dibayar, stok belum berkurang. Tabel baru saja, data lama tidak tersentuh (pesanan dari masa pratinjau dipindah
   * dari penyimpanan kecil oleh db/pesanan.ts saat pertama dibaca).
   * - Isi pesanan (barang keranjang) dan baris nota (nama, jumlah, harga saat dipesan) disimpan sebagai JSON dalam satu
   *   baris: selalu dibaca/ditulis utuh bersama pesanannya, tidak pernah dicari per barang; satu baris = satu perubahan
   *   (mudah disinkronkan kelak). Barang yang benar-benar terjual tetap tercatat per baris di transaction_items.
   * - Dibayar / dibatalkan = status (tidak dihapus); `transaction_id` = transaksi yang membayarnya.
   * - `number` (PSN-YYMMDD-NN) terpisah dari ID; tidak dibuat unik di database supaya sinkronisasi antar HP kelak tidak
   *   bentrok (nomor berikutnya dihitung dari semua nomor hari itu).
   */
  (db) => {
    db.execSync(`
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        number TEXT NOT NULL,
        customer_id TEXT NOT NULL REFERENCES customers(id),
        customer_name TEXT NOT NULL,
        items_json TEXT NOT NULL,
        lines_json TEXT NOT NULL,
        extra_discount INTEGER NOT NULL DEFAULT 0 CHECK (extra_discount >= 0),
        total INTEGER NOT NULL CHECK (total >= 0),
        status TEXT NOT NULL DEFAULT 'MENUNGGU' CHECK (status IN ('MENUNGGU', 'DIBAYAR', 'DIBATALKAN')),
        transaction_id TEXT REFERENCES transactions(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        device_id TEXT NOT NULL
      );
      CREATE INDEX orders_status ON orders(status, created_at);
      CREATE INDEX orders_number ON orders(number);
    `);
  },
  /*
   * 16 (19/11/2026): Uang Keluar Barang Masuk dari Kas Tunai ATAU Saldo QRIS (pemilik, Log Q-319; sebelumnya selalu Kas
   * Tunai, Q-195 d). Dua kolom baru berbawaan 'TUNAI', jadi semua data lama tetap tercatat dari Kas Tunai persis seperti
   * sebelumnya (angka Laporan tidak berubah):
   * - shopping_sessions.paid_from: dipilih saat [Selesaikan Belanja], dipakai semua produk belanja itu saat masuk stok.
   * - stock_adjustments.cash_account: akun yang benar-benar dipakai setiap Barang Masuk (disalin dari belanjanya, atau
   *   dipilih di Sesuaikan Stok mode Manual). Disimpan di setiap catatan supaya Laporan tidak bergantung pada belanja.
   */
  (db) => {
    db.execSync(`
      ALTER TABLE shopping_sessions ADD COLUMN paid_from TEXT NOT NULL DEFAULT 'TUNAI' CHECK (paid_from IN ('TUNAI', 'QRIS'));
      ALTER TABLE stock_adjustments ADD COLUMN cash_account TEXT NOT NULL DEFAULT 'TUNAI' CHECK (cash_account IN ('TUNAI', 'QRIS'));
    `);
  },
  /*
   * 17 (pemilik 20/11/2026, Log Q-324; mengubah Q-225): Perkiraan Harga Beli ikut ke Sedang Belanja. Produk tanpa Harga Beli
   * Terakhir yang punya Perkiraan Harga Beli kini mendapat Total Biaya awal = Didapat × perkiraan (tampil "(perkiraan)"),
   * dan ikut berubah saat Didapat diubah, sampai Total Biaya diisi sendiri.
   * - shopping_items.estimated_price: perkiraan yang dibawa dari item Rencana saat mulai belanja (boleh kosong).
   * Data lama: item yang sedang dibelanjakan diisi dari item Rencana asalnya. Item Rencana diarsip pada detik yang sama
   * dengan dibuatnya item belanja (startShopping), jadi pasangannya pasti. Total Biaya hanya diisi untuk item yang SEDANG
   * dibelanjakan, belum diisi sendiri, dan tanpa Harga Beli Terakhir (sama dengan aturan barunya); rumus sama dengan
   * estimasi: pcs = jumlah × harga, berat = gram × harga per kg / 1000 dibulatkan setengah ke atas. Riwayat tidak diubah.
   */
  (db) => {
    db.execSync(`
      ALTER TABLE shopping_items ADD COLUMN estimated_price INTEGER CHECK (estimated_price IS NULL OR estimated_price > 0);
      UPDATE shopping_items SET estimated_price = (
        SELECT pl.estimated_price FROM shopping_plan_items pl
         WHERE pl.product_id = shopping_items.product_id AND pl.archived_at = shopping_items.created_at AND pl.estimated_price > 0
         LIMIT 1
      );
      UPDATE shopping_items SET total_cost = (
        SELECT CASE p.unit_type WHEN 'WEIGHT' THEN (shopping_items.obtained_qty * shopping_items.estimated_price + 500) / 1000
                                ELSE shopping_items.obtained_qty * shopping_items.estimated_price END
          FROM products p WHERE p.id = shopping_items.product_id
      )
       WHERE estimated_price IS NOT NULL AND total_cost IS NULL AND cost_is_manual = 0
         AND (last_price_snapshot IS NULL OR last_price_snapshot <= 1)
         AND session_id IN (SELECT id FROM shopping_sessions WHERE status = 'SEDANG');
    `);
  },
  /**
   * 18 (01/12/2026): indeks untuk data yang sangat banyak (uji toko ramai setahun: 45.000 transaksi, 7.600 pembayaran
   * hutang; Log Q-439). Hanya menambah indeks: data tidak berubah, aman untuk database lama mana pun.
   * - transactions_open_debt: hutang yang belum lunas (daftar Hutang, kartu Hutang Dashboard setiap kembali ke Dashboard,
   *   Loyalitas, Piutang Laporan). Indeks sebagian (hanya baris BELUM_LUNAS) jadi kecil sekali; dulu seluruh tabel dibaca.
   * - transactions_paid_off: hutang menurut tanggal lunas (Loyalitas: hutang lama yang lunas di periode; Piutang).
   * - transactions_cash: Saldo Awal Laporan dijumlahkan dari indeks ini saja (semua kolom yang dibutuhkan ada di indeks),
   *   tanpa membaca baris tabelnya.
   * - debt_payments_paid: pembayaran hutang menurut tanggal bayar (Laporan periode).
   */
  (db) => {
    db.execSync(`
      CREATE INDEX transactions_open_debt ON transactions(payment_method, status) WHERE payment_status = 'BELUM_LUNAS';
      CREATE INDEX transactions_paid_off ON transactions(paid_off_at) WHERE payment_method = 'HUTANG';
      CREATE INDEX transactions_cash ON transactions(created_at, status, payment_method, total, mdr_fee);
      CREATE INDEX debt_payments_paid ON debt_payments(paid_at);
    `);
  },
  /**
   * 19 (01/12/2026): ringkasan Uang Masuk per jam untuk Saldo Awal Laporan (Log Q-439). Dulu Saldo Awal menjumlahkan semua
   * transaksi sejak awal setiap Laporan dibuka (±125–213 ms di HP dengan data setahun, terus bertambah setiap tahun).
   * `cash_in_hourly` = jumlah per jam (UTC, "YYYY-MM-DDTHH"), per akun, per jenis, dengan aturan yang sama persis dengan
   * `domain/arus-kas.ts` `cashIn`:
   * - JUAL: transaksi sah Tunai/QRIS (total + MDR) pada jam transaksinya;
   * - DP / CICILAN: pembayaran hutang sah milik transaksi sah (jumlah + MDR) pada jam bayarnya.
   * Per jam (bukan per hari) supaya batas periode tengah malam di zona waktu mana pun (WIB/WITA/WIT) jatuh tepat di batas jam.
   * Diisi dari data yang ada, lalu dijaga trigger pada setiap tambah/ubah/hapus transaksi dan pembayaran: perubahan status,
   * total, MDR, cara bayar, waktu; pembayaran ikut gugur/kembali saat transaksi hutangnya dibatalkan/disahkan lagi; hapus
   * transaksi atau pembayaran dalam urutan mana pun. Isinya turunan (bisa dihitung ulang dari tabel asal), jadi bukan data
   * sinkronisasi. Diuji sama persis dengan hitungan langsung pada data setahun untuk semua kasus itu (Log Q-439).
   */
  (db) => {
    db.execSync(`
      CREATE TABLE cash_in_hourly (
        hour TEXT NOT NULL,
        method TEXT NOT NULL CHECK (method IN ('TUNAI', 'QRIS')),
        kind TEXT NOT NULL CHECK (kind IN ('JUAL', 'DP', 'CICILAN')),
        amount INTEGER NOT NULL,
        mdr INTEGER NOT NULL,
        PRIMARY KEY (hour, method, kind)
      ) WITHOUT ROWID;
      INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
        SELECT substr(created_at, 1, 13), payment_method, 'JUAL', SUM(total), SUM(mdr_fee) FROM transactions
         WHERE status = 'VALID' AND payment_method IN ('TUNAI', 'QRIS') GROUP BY 1, 2;
      INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
        SELECT substr(p.paid_at, 1, 13), p.method, p.kind, SUM(p.amount), SUM(p.mdr_fee) FROM debt_payments p JOIN transactions t ON t.id = p.transaction_id
         WHERE p.status = 'VALID' AND t.status = 'VALID' GROUP BY 1, 2, 3;
      CREATE TRIGGER cash_in_tx_insert AFTER INSERT ON transactions
        WHEN NEW.status = 'VALID' AND NEW.payment_method IN ('TUNAI', 'QRIS') BEGIN
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr) VALUES (substr(NEW.created_at, 1, 13), NEW.payment_method, 'JUAL', NEW.total, NEW.mdr_fee)
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
      END;
      CREATE TRIGGER cash_in_tx_update AFTER UPDATE OF status, payment_method, total, mdr_fee, created_at ON transactions BEGIN
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
          SELECT substr(OLD.created_at, 1, 13), OLD.payment_method, 'JUAL', -OLD.total, -OLD.mdr_fee WHERE OLD.status = 'VALID' AND OLD.payment_method IN ('TUNAI', 'QRIS')
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
          SELECT substr(NEW.created_at, 1, 13), NEW.payment_method, 'JUAL', NEW.total, NEW.mdr_fee WHERE NEW.status = 'VALID' AND NEW.payment_method IN ('TUNAI', 'QRIS')
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
          SELECT substr(paid_at, 1, 13), method, kind, -SUM(amount), -SUM(mdr_fee) FROM debt_payments
           WHERE transaction_id = OLD.id AND status = 'VALID' AND OLD.status = 'VALID' AND NEW.status <> 'VALID' GROUP BY 1, 2, 3
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
          SELECT substr(paid_at, 1, 13), method, kind, SUM(amount), SUM(mdr_fee) FROM debt_payments
           WHERE transaction_id = NEW.id AND status = 'VALID' AND OLD.status <> 'VALID' AND NEW.status = 'VALID' GROUP BY 1, 2, 3
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
      END;
      CREATE TRIGGER cash_in_tx_delete AFTER DELETE ON transactions WHEN OLD.status = 'VALID' BEGIN
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
          SELECT substr(OLD.created_at, 1, 13), OLD.payment_method, 'JUAL', -OLD.total, -OLD.mdr_fee WHERE OLD.payment_method IN ('TUNAI', 'QRIS')
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
          SELECT substr(paid_at, 1, 13), method, kind, -SUM(amount), -SUM(mdr_fee) FROM debt_payments
           WHERE transaction_id = OLD.id AND status = 'VALID' GROUP BY 1, 2, 3
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
      END;
      CREATE TRIGGER cash_in_payment_insert AFTER INSERT ON debt_payments
        WHEN NEW.status = 'VALID' AND (SELECT status FROM transactions WHERE id = NEW.transaction_id) = 'VALID' BEGIN
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr) VALUES (substr(NEW.paid_at, 1, 13), NEW.method, NEW.kind, NEW.amount, NEW.mdr_fee)
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
      END;
      CREATE TRIGGER cash_in_payment_update AFTER UPDATE OF status, amount, method, mdr_fee, kind, paid_at, transaction_id ON debt_payments BEGIN
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
          SELECT substr(OLD.paid_at, 1, 13), OLD.method, OLD.kind, -OLD.amount, -OLD.mdr_fee
           WHERE OLD.status = 'VALID' AND (SELECT status FROM transactions WHERE id = OLD.transaction_id) = 'VALID'
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr)
          SELECT substr(NEW.paid_at, 1, 13), NEW.method, NEW.kind, NEW.amount, NEW.mdr_fee
           WHERE NEW.status = 'VALID' AND (SELECT status FROM transactions WHERE id = NEW.transaction_id) = 'VALID'
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
      END;
      CREATE TRIGGER cash_in_payment_delete AFTER DELETE ON debt_payments
        WHEN OLD.status = 'VALID' AND (SELECT status FROM transactions WHERE id = OLD.transaction_id) = 'VALID' BEGIN
        INSERT INTO cash_in_hourly (hour, method, kind, amount, mdr) VALUES (substr(OLD.paid_at, 1, 13), OLD.method, OLD.kind, -OLD.amount, -OLD.mdr_fee)
          ON CONFLICT (hour, method, kind) DO UPDATE SET amount = amount + excluded.amount, mdr = mdr + excluded.mdr;
      END;
    `);
  },
];

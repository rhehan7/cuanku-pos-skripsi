/**
 * Kode penyimpanan HP yang asli (`app/src/db/*.ts`, `app/src/domain/*.ts`) di laptop, tanpa HP: TypeScript diterjemahkan dengan
 * `typescript` milik app, modul Expo diganti tiruan kecil (SQLite → node:sqlite, kv-store → Map, crypto → node:crypto).
 * Dipakai migrasi-check, audit-check, dan acak-check. Butuh Node 22.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '../../app/src');
const require = createRequire(path.resolve(here, '../../app/package.json'));
const ts = require('typescript');

// --- Tiruan modul Expo -------------------------------------------------------------------------------------------
const sqlite = new DatabaseSync(':memory:');
const adapter = {
  execSync: (sql) => sqlite.exec(sql),
  runSync: (sql, params = []) => sqlite.prepare(sql).run(...params),
  getFirstSync: (sql, params = []) => sqlite.prepare(sql).get(...params) ?? null,
  getAllSync: (sql, params = []) => sqlite.prepare(sql).all(...params),
  withTransactionSync: (fn) => {
    sqlite.exec('BEGIN');
    try {
      fn();
      sqlite.exec('COMMIT');
    } catch (e) {
      sqlite.exec('ROLLBACK');
      throw e;
    }
  },
};
const kv = new Map();
class FakeFile {
  constructor(...p) {
    this.uri = p.map((x) => (typeof x === 'string' ? x : x.uri)).join('/');
    this.exists = false;
  }
  create() {}
  delete() {}
  moveSync() {}
}
const mocks = {
  'expo-crypto': { randomUUID },
  'expo-file-system': { File: FakeFile, Directory: FakeFile, Paths: { document: { uri: 'doc' } } },
  'expo-image-picker': {},
  'expo-image-manipulator': { ImageManipulator: {}, SaveFormat: { WEBP: 'webp' } },
  'expo-sqlite': { openDatabaseSync: () => adapter },
  'expo-sqlite/kv-store': {
    __esModule: true,
    default: {
      getItemSync: (k) => (kv.has(k) ? kv.get(k) : null),
      setItemSync: (k, v) => kv.set(k, v),
      removeItemSync: (k) => kv.delete(k),
      getAllKeysSync: () => [...kv.keys()],
    },
  },
};
// Batas jumlah migrasi (untuk membuat database versi lama dengan kode yang sama)
globalThis.__MIG_LIMIT = undefined;

// --- Pemuat TypeScript + alias '@/' ------------------------------------------------------------------------------
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request in mocks) return request;
  if (request === '@/sync/perangkat') return 'mock:cms';
  if (request.startsWith('@/')) request = path.join(src, request.slice(2));
  if (request.startsWith('.') || path.isAbsolute(request)) {
    const base = path.isAbsolute(request) ? request : path.resolve(path.dirname(parent.filename), request);
    for (const ext of ['.ts', '.tsx', '/index.ts']) {
      try {
        readFileSync(base + ext);
        return base + ext;
      } catch {
        /* coba berikutnya */
      }
    }
  }
  return origResolve.call(this, request, parent, ...rest);
};
const origLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  if (request in mocks) return mocks[request];
  if (request === '@/sync/perangkat') return { installationId: () => 'uji-hp' };
  return origLoad.call(this, request, parent, ...rest);
};
Module._extensions['.ts'] = (mod, filename) => {
  let code = readFileSync(filename, 'utf8');
  // migrasi.ts: migrasi bisa dibatasi untuk membuat database versi lama
  if (filename.endsWith(`db${path.sep}migrasi.ts`)) code += '\nif (globalThis.__MIG_LIMIT !== undefined) exports.MIGRATIONS.length = globalThis.__MIG_LIMIT;\n';
  const out = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: filename });
  mod._compile(out.outputText, filename);
};
/** Muat ulang modul aplikasi dari awal (mis. sesudah batas migrasi `__MIG_LIMIT` diubah). */
const fresh = (rel) => {
  for (const k of Object.keys(require.cache)) if (k.startsWith(src)) delete require.cache[k];
  return require(path.join(src, rel));
};

/** Fungsi produk + kategori + stok dalam satu objek: sejak refactor 11/12/2026 ketiganya file terpisah (db/kategori.ts, db/stok.ts). */
const withCategoryAndStock = (produkModule) => ({ ...produkModule, ...require(path.join(src, 'db/kategori.ts')), ...require(path.join(src, 'db/stok.ts')) });

export { fresh, kv, path, require, sqlite, src, withCategoryAndStock };

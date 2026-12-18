/**
 * Versi web (pratinjau di browser saja) dari prefs.ts: memakai localStorage, karena
 * expo-sqlite di web butuh pengaturan wasm + header khusus yang tidak diperlukan untuk pratinjau.
 */
interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const store = (): KeyValue | null => {
  try {
    return (globalThis as { localStorage?: KeyValue }).localStorage ?? null;
  } catch {
    return null;
  }
};

export function getPref(key: string): string | null {
  return store()?.getItem(key) ?? null;
}

export function setPref(key: string, value: string): void {
  store()?.setItem(key, value);
}

export function removePref(key: string): void {
  store()?.removeItem(key);
}

/** Semua kunci preferensi yang tersimpan (pasangan `prefKeys` di prefs.ts). */
export function prefKeys(): string[] {
  try {
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    return storage ? Object.keys(storage) : [];
  } catch {
    return [];
  }
}

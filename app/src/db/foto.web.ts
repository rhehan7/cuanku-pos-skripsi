/**
 * Versi web (pratinjau di browser saja) dari foto.ts: browser tidak punya folder aplikasi, jadi hasil olahan disimpan
 * sebagai data URI (WebP base64, ±30–70 KB untuk foto produk) langsung di data produk / pengaturan (localStorage).
 */
import { pickAndProcess, storeProcessed, type CropArea, type PhotoKind, type PhotoSource, type PickResult } from './foto.shared';

export { cropRaw, pickProblem, pickRaw, rotateRaw, type CropArea, type PhotoKind, type PhotoSource, type PickResult, type RawPhoto } from './foto.shared';

const persist = (uri: string, base64?: string): string => (base64 ? `data:image/webp;base64,${base64}` : uri);

export const pickPhoto = (kind: PhotoKind, source: PhotoSource): Promise<PickResult> => pickAndProcess(kind, source, { base64: true, persist });

/** Sama dengan versi HP: bagian yang terlihat di kotak layar potong → foto produk (data URI). */
export const storeCroppedPhoto = (uri: string, area: CropArea): Promise<string> => storeProcessed('produk', uri, { base64: true, persist }, area);

/** Data URI tidak perlu dihapus terpisah: ikut hilang saat data produk / pengaturan diubah. */
export function deletePhoto(_uri: string | null | undefined): void {}

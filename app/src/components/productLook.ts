import type { IconName } from './Icon';
import type { PhotoTone } from './ProductCard';

/** Produk tanpa foto: ikon kategori (§1.1) + warna area foto di Modern. Dipakai Kelola Produk (P-01) dan Catat Transaksi (T-01). */
const CATEGORY_LOOK: Record<string, { icon: IconName; tone: PhotoTone }> = {
  Sembako: { icon: 'rice', tone: 'primary' },
  Minuman: { icon: 'cup-outline', tone: 'tertiary' },
  'Makanan Ringan': { icon: 'cookie-outline', tone: 'accent' },
  Rokok: { icon: 'smoking', tone: 'accent' },
  'Kebutuhan Rumah': { icon: 'spray-bottle', tone: 'primary' },
};

export const lookOf = (category: string) => CATEGORY_LOOK[category] ?? { icon: 'package-variant-closed' as IconName, tone: 'accent' as PhotoTone };

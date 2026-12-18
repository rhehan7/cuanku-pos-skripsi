import { HomeRedirect } from '@/build/HomeRedirect';
import { preview } from '@/build/preview';

// Halaman pratinjau: tidak ada di build UAT/pilot, alamatnya diarahkan ke Dashboard (Log Q-378)
export default preview ? preview.FondasiVisualScreen : HomeRedirect;

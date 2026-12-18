import { HomeRedirect } from '@/build/HomeRedirect';
import { preview } from '@/build/preview';

// Layar awal: daftar Pratinjau di pengembangan, Dashboard di build UAT/pilot (Log Q-288 d, Q-378)
export default preview ? preview.PratinjauScreen : HomeRedirect;

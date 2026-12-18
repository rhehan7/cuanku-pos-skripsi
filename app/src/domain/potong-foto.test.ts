import { centeredView, clampView, cropRect, displayedSize, MAX_ZOOM, minZoom, zoomAtCenter } from './potong-foto';

// Foto kamera mendatar 4000×3000, kotak 300 titik di layar
const photo = { width: 4000, height: 3000 };
const box = 300;
// Foto kamera tegak 1500×2000 (kasus pemilik: botol tinggi, Log Q-387)
const tall = { width: 1500, height: 2000 };
// Dibulatkan 3 angka di belakang koma (hitungan pecahan)
const round = (values: object) => Object.fromEntries(Object.entries(values as Record<string, number>).map(([k, v]) => [k, Math.round(v * 1000) / 1000 || 0]));

describe('Layar potong foto (Log Q-385, Q-387)', () => {
  it('awal: seluruh foto terlihat (tidak ada yang terpotong), di tengah kotak', () => {
    const view = centeredView(tall, box);
    expect(view.zoom).toBe(minZoom(tall));
    expect(round(displayedSize(tall, box, view.zoom))).toEqual({ width: 225, height: 300 });
    expect(round(view)).toEqual({ zoom: 0.75, x: 37.5, y: 0 });
    // Disimpan utuh: 1500×2000 (tidak persegi)
    expect(cropRect(view, tall, box)).toEqual({ originX: 0, originY: 0, width: 1500, height: 2000 });
  });

  it('perbesar sampai menutupi kotak (zoom 1): potongan persegi di tengah', () => {
    const view = zoomAtCenter(centeredView(photo, box), 1, photo, box);
    expect(round(view)).toEqual({ zoom: 1, x: -50, y: 0 });
    expect(cropRect(view, photo, box)).toEqual({ originX: 500, originY: 0, width: 3000, height: 3000 });
  });

  it('digeser terlalu jauh: sisi yang menutupi kotak tidak menyisakan celah; sisi yang kecil tetap di tengah', () => {
    expect(clampView({ zoom: 1, x: 80, y: -40 }, photo, box)).toEqual({ zoom: 1, x: 0, y: 0 });
    expect(clampView({ zoom: 1, x: -500, y: 0 }, photo, box)).toEqual({ zoom: 1, x: -100, y: 0 });
    expect(round(clampView({ zoom: 0.75, x: -90, y: 0 }, tall, box))).toEqual({ zoom: 0.75, x: 37.5, y: 0 });
  });

  it('perbesar 2×: titik tengah tetap, yang dipotong separuh sisi', () => {
    const view = zoomAtCenter(zoomAtCenter(centeredView(photo, box), 1, photo, box), 2, photo, box);
    expect(round(view)).toEqual({ zoom: 2, x: -250, y: -150 });
    expect(cropRect(view, photo, box)).toEqual({ originX: 1250, originY: 750, width: 1500, height: 1500 });
  });

  it('perbesaran dibatasi: paling kecil foto utuh, paling besar 4', () => {
    expect(zoomAtCenter(centeredView(photo, box), 10, photo, box).zoom).toBe(MAX_ZOOM);
    expect(zoomAtCenter(centeredView(photo, box), 0.1, photo, box).zoom).toBe(0.75);
    expect(minZoom({ width: 512, height: 512 })).toBe(1);
  });
});

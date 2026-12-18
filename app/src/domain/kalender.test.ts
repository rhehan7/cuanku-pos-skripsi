import { dayState, isFuture, monthGrid, monthTitle, shortRange, tapDay } from './kalender';

const d = (m: number, day: number) => new Date(2026, m, day);

describe('Kalender Pilih Periode (L-02)', () => {
  it('November 2026 mulai Minggu → 6 kolom kosong di awal (Senin dulu), 6 minggu', () => {
    const g = monthGrid(2026, 10);
    expect(g[0].slice(0, 6)).toEqual([null, null, null, null, null, null]);
    expect(g[0][6]).toEqual(d(10, 1));
    expect(g.length).toBe(6);
    expect(g.every((w) => w.length === 7)).toBe(true);
    expect(monthTitle(2026, 10)).toBe('November 2026');
  });

  it('Februari 2027 mulai Senin, 28 hari → tepat 4 minggu tanpa baris kosong', () => {
    const g = monthGrid(2027, 1);
    expect(g.length).toBe(4);
    expect(g[0][0]).toEqual(new Date(2027, 1, 1));
  });

  it('dua ketukan = rentang; tertukar dibetulkan; ketukan ketiga memulai baru; tanggal sama = satu hari', () => {
    const a = tapDay(null, d(10, 5));
    expect(a).toEqual({ start: d(10, 5), end: null });
    expect(tapDay(a, d(10, 9))).toEqual({ start: d(10, 5), end: d(10, 9) });
    expect(tapDay(a, d(10, 2))).toEqual({ start: d(10, 2), end: d(10, 5) });
    expect(tapDay({ start: d(10, 2), end: d(10, 5) }, d(10, 7))).toEqual({ start: d(10, 7), end: null });
    expect(tapDay(a, d(10, 5))).toEqual({ start: d(10, 5), end: d(10, 5) });
  });

  it('letak tanggal terhadap rentang; tanggal setelah hari ini tidak bisa dipilih', () => {
    const r = { start: d(10, 5), end: d(10, 9) };
    expect([4, 5, 7, 9, 10].map((x) => dayState(r, d(10, x)))).toEqual([null, 'start', 'between', 'end', null]);
    expect(dayState({ start: d(10, 5), end: null }, d(10, 5))).toBe('single');
    expect(isFuture(d(10, 11), new Date(2026, 10, 10, 23))).toBe(true);
    expect(isFuture(d(10, 10), new Date(2026, 10, 10, 1))).toBe(false);
  });

  it('label ringkas rentang untuk chip', () => {
    expect(shortRange(d(10, 10), d(10, 10))).toBe('10 Nov');
    expect(shortRange(d(10, 1), d(10, 10))).toBe('1–10 Nov');
    expect(shortRange(d(9, 28), d(10, 2))).toBe('28 Okt – 2 Nov');
    expect(shortRange(d(11, 30), new Date(2027, 0, 2))).toBe('30 Des 2026 – 2 Jan 2027');
  });
});

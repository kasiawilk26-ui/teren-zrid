import { describe, it, expect } from 'vitest';
import { cameraHeading, nearestParcels, suggestParcel, searchTexts, parcelLocation } from '../src/lib/geo.js';
import { fromWgs84, toWgs84 } from '../src/lib/crs.js';

const drawing = {
  layers: [
    { name: 'TERYT_PAS_T_0', kind: 'teryt', texts: [{ x: 100, y: 100, text: '180202_2_0002_10030/1' }, { x: 300, y: 300, text: '180202_2_0002_555' }] },
    { name: 'NR_DZIALEK_PAS_T_0', kind: 'nr_pas', texts: [{ x: 101, y: 99, text: '10030/1' }] },
    { name: 'NR_JR_PAS_T_0', kind: 'jr', texts: [{ x: 102, y: 102, text: '180202_2_0002_G1009' }] },
    { name: 'DZIALKI_L_0', kind: 'dzialki', texts: [], lines: [] },
  ],
};

describe('kompas – kierunek aparatu', () => {
  it('tablet pionowo, tył w stronę północy → 0°', () => {
    // beta = 90: urządzenie postawione pionowo, ekran do użytkownika
    expect(cameraHeading(0, 90, 0)).toBeCloseTo(0, 5);
  });
  it('obrót alpha=90 (przeciwnie do wskazówek) → aparat na zachód (270°)', () => {
    expect(cameraHeading(90, 90, 0)).toBeCloseTo(270, 5);
  });
  it('leżący płasko → kierunek górnej krawędzi (360 - alpha)', () => {
    expect(cameraHeading(30, 0, 0)).toBeCloseTo(330, 5);
  });
  it('brak danych → null', () => {
    expect(cameraHeading(null, 0, 0)).toBe(null);
  });
});

describe('działki w pobliżu i wyszukiwanie', () => {
  it('najbliższe, bez powtórzeń', () => {
    const n = nearestParcels(drawing, 100, 100);
    expect(n.map((p) => p.text)).toEqual(['180202_2_0002_10030/1', '10030/1']);
  });
  it('podpowiedź: TERYT ma pierwszeństwo', () => {
    expect(suggestParcel(drawing, 101, 99).text).toBe('180202_2_0002_10030/1');
    expect(suggestParcel(drawing, 5000, 5000)).toBe(null);
  });
  it('szukanie po numerze, JR i TERYT', () => {
    expect(searchTexts(drawing, '10030/1')[0].text).toBe('10030/1');
    expect(searchTexts(drawing, 'g1009')[0].kind).toBe('jr');
    expect(searchTexts(drawing, '555')[0].text).toBe('180202_2_0002_555');
    expect(searchTexts(drawing, '')).toEqual([]);
  });
  it('położenie numeru działki', () => {
    expect(parcelLocation(drawing, '10030/1')).toEqual([101, 99]);
  });
});

describe('układy współrzędnych', () => {
  it('WGS84 ↔ PL-2000/7 (Domaradz)', () => {
    const [e, n] = fromWgs84('EPSG:2178', 21.95, 49.79);
    expect(e).toBeGreaterThan(7560000);
    expect(e).toBeLessThan(7580000);
    expect(n).toBeGreaterThan(5500000);
    const [lon, lat] = toWgs84('EPSG:2178', e, n);
    expect(lon).toBeCloseTo(21.95, 7);
    expect(lat).toBeCloseTo(49.79, 7);
  });
  it('PL-1992', () => {
    const [e, n] = fromWgs84('EPSG:2180', 19, 52);
    expect(e).toBeCloseTo(500000, 0);
    expect(n).toBeGreaterThan(400000);
  });
});

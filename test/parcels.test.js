import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildParcels, parcelAt, nodeSegments, polygonizeSegments, nearestCorner, parcelInDirection } from '../src/lib/parcels.js';
import { parseDxf, decodeDxfBytes } from '../src/lib/dxf.js';

const layer = (name, kind, lines = [], texts = []) => ({ name, norm: name, kind, lines, texts, points: [] });

describe('poligony z linii', () => {
  it('kwadrat podzielony linią na dwie działki (styk „T” i przecięcie)', () => {
    // kwadrat 0..10 i linia pionowa x=4 wystająca poza kwadrat (wiszące końce)
    const segs = nodeSegments([
      [0, 0, 10, 0],
      [10, 0, 10, 10],
      [10, 10, 0, 10],
      [0, 10, 0, 0],
      [4, -2, 4, 12],
    ]);
    const { polygons, dangling } = polygonizeSegments(segs);
    expect(polygons.map((p) => Math.round(p.area)).sort((a, b) => a - b)).toEqual([40, 60]);
    expect(dangling).toBe(2);
  });

  it('enklawa jako otwór; numer z napisu w środku; rodzaj zajęcia z warstwy', () => {
    const d = {
      layers: [
        layer('DZIALKI_L_0', 'dzialki', [
          [0, 0, 20, 0, 20, 20, 0, 20, 0, 0],
          [5, 5, 10, 5, 10, 10, 5, 10, 5, 5],
        ]),
        layer('TERYT_PAS', 'teryt', [], [{ x: 15, y: 15, text: '180202_2_0002_100/1' }]),
        layer('NR_DZIALEK_PAS', 'nr_pas', [], [{ x: 15, y: 16, text: '100/1' }]),
        layer('NR_JR_PAS', 'jr', [], [{ x: 15, y: 14, text: '180202_2_0002_G1' }]),
        layer('CZASOWE_ZAJECIE', 'nr_czasowe', [], [{ x: 7, y: 7, text: '200' }]),
        layer('NR_PRZED', 'nr_przed', [], [{ x: 50, y: 50, text: 'poza' }]),
      ],
    };
    const { parcels, stats } = buildParcels(d);
    expect(parcels.filter((p) => p.id)).toHaveLength(2);
    const big = parcels.find((p) => p.teryt);
    expect(big).toMatchObject({ id: '180202_2_0002_100/1', nr: '100/1', jr: '180202_2_0002_G1', occ: 'pas', area: 375 });
    expect(big.rings).toHaveLength(2); // z otworem
    const small = parcels.find((p) => p.id === '200');
    expect(small).toMatchObject({ occ: 'czasowe', area: 25 });
    expect(stats.numeryPozaObszarami).toBe(1);
    expect(parcelAt(parcels, 7, 7).id).toBe('200');
    expect(parcelAt(parcels, 15, 15).id).toBe('180202_2_0002_100/1');
    expect(parcelAt(parcels, 30, 30)).toBe(null);
  });
});

describe('narożniki i kierunek', () => {
  // cztery działki 10×10 stykające się w punkcie (10,10)
  const sq = (x0, y0, id) => ({
    id,
    area: 100,
    bbox: [x0, y0, x0 + 10, y0 + 10],
    rings: [
      [
        [x0, y0],
        [x0 + 5, y0], // punkt na boku – nie narożnik
        [x0 + 10, y0],
        [x0 + 10, y0 + 10],
        [x0, y0 + 10],
        [x0, y0],
      ],
    ],
  });
  const parcels = [sq(0, 0, 'SW'), sq(10, 0, 'SE'), sq(0, 10, 'NW'), sq(10, 10, 'NE')];

  it('najbliższy narożnik, bez punktów na bokach', () => {
    expect(nearestCorner(parcels, 11, 9, 5)).toMatchObject({ x: 10, y: 10 });
    expect(nearestCorner(parcels, 5.2, 0.3, 2)).toBe(null); // (5,0) to punkt na boku
    expect(nearestCorner(parcels, 50, 50, 5)).toBe(null);
  });

  it('działka w kierunku zdjęcia z narożnika', () => {
    expect(parcelInDirection(parcels, 10, 10, 45).id).toBe('NE');
    expect(parcelInDirection(parcels, 10, 10, 135).id).toBe('SE');
    expect(parcelInDirection(parcels, 10, 10, 225).id).toBe('SW');
    expect(parcelInDirection(parcels, 10, 10, 315).id).toBe('NW');
    expect(parcelInDirection(parcels, 10, 10, null)).toBe(null);
  });
});

const sample = fileURLToPath(new URL('../test-dane/WarstwyOstateczne.DXF', import.meta.url));
describe.skipIf(!existsSync(sample))('S-19: działki z DZIALKI_L_0 (porównanie z GeoZRID: 1743)', () => {
  it('buduje działki z numerami', () => {
    const r = parseDxf(decodeDxfBytes(readFileSync(sample)));
    const { parcels, stats } = buildParcels(r);
    console.log('S-19:', JSON.stringify(stats));
    expect(stats.zrodlo).toEqual(['DZIALKI']);
    const named = parcels.filter((p) => p.id);
    expect(named.length).toBeGreaterThan(1700);
    expect(parcels.some((p) => p.unnamed && p.key)).toBe(true);
    expect(named.length).toBeLessThan(1800);
    expect(parcels.filter((p) => p.occ === 'pas').length).toBeGreaterThan(700);
    expect(parcels.some((p) => p.teryt && p.jr)).toBe(true);
  }, 120000);
});

describe('obszary bez numeru', async () => {
  const { applyAreaNames } = await import('../src/lib/parcels.js');
  it('nadany numer zamienia obszar w działkę', () => {
    const ps = [{ id: 'A', area: 5 }, { id: null, unnamed: true, key: 'k1', area: 3 }, { id: null, unnamed: true, key: 'k2', area: 2 }];
    const out = applyAreaNames(ps, { k1: { id: '2122 (2)', occ: 'czasowe' } });
    expect(out[1]).toMatchObject({ id: '2122 (2)', occ: 'czasowe', custom: true });
    expect(out[2].id).toBe(null);
    expect(out[0]).toBe(ps[0]);
  });
});

describe('numer kolejnego obszaru działki', async () => {
  const { nextAreaName } = await import('../src/lib/parcels.js');
  it('(2), a gdy zajęte – (3); wskazanie obszaru (2) też daje następny wolny', () => {
    const ps = [{ id: '2435/1' }, { id: null }];
    expect(nextAreaName('2435/1', ps)).toBe('2435/1 (2)');
    ps.push({ id: '2435/1 (2)' });
    expect(nextAreaName('2435/1', ps)).toBe('2435/1 (3)');
    expect(nextAreaName('2435/1 (2)', ps)).toBe('2435/1 (3)');
    expect(nextAreaName('', ps)).toBe('');
  });
});

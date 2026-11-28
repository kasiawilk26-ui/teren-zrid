import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildParcels, parcelAt, nodeSegments, polygonizeSegments } from '../src/lib/parcels.js';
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
    expect(parcels).toHaveLength(2);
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

const sample = fileURLToPath(new URL('../test-dane/WarstwyOstateczne.DXF', import.meta.url));
describe.skipIf(!existsSync(sample))('S-19: działki z DZIALKI_L_0 (porównanie z GeoZRID: 1743)', () => {
  it('buduje działki z numerami', () => {
    const r = parseDxf(decodeDxfBytes(readFileSync(sample)));
    const { parcels, stats } = buildParcels(r);
    console.log('S-19:', JSON.stringify(stats));
    expect(stats.zrodlo).toEqual(['DZIALKI']);
    expect(parcels.length).toBeGreaterThan(1700);
    expect(parcels.length).toBeLessThan(1800);
    expect(parcels.filter((p) => p.occ === 'pas').length).toBeGreaterThan(700);
    expect(parcels.some((p) => p.teryt && p.jr)).toBe(true);
  }, 120000);
});

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseDxf, normalizeLayerName, classifyLayer, cleanText, decodeDxfBytes, guessCrs } from '../src/lib/dxf.js';

const dxf = (entities, sep = '\r\n') =>
  ['0', 'SECTION', '2', 'HEADER', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...entities, '0', 'ENDSEC', '0', 'EOF'].join(sep);

const line = (layer, x1, y1, x2, y2) => ['0', 'LINE', '8', layer, ' 10', x1, ' 20', y1, ' 30', '0.0', ' 11', x2, ' 21', y2, ' 31', '0.0'];
const text = (layer, x, y, t, extra = []) => ['0', 'TEXT', '8', layer, ' 10', x, ' 20', y, ' 40', '2.5', '  1', t, ...extra];

describe('nazwy warstw', () => {
  it('usuwa doklejane _L_0/_T_0', () => {
    expect(normalizeLayerName('DRO_GR_PASA_DROGOWEGO_S19_L_0_L_0_L_0')).toBe('DRO_GR_PASA_DROGOWEGO_S19');
    expect(normalizeLayerName('NR_JR_PAS_T_0_T_0_T_0')).toBe('NR_JR_PAS');
    expect(normalizeLayerName('DZIALKI_L_0')).toBe('DZIALKI');
  });
  it('rozpoznaje rodzaje warstw S-19', () => {
    expect(classifyLayer('DRO_GR_PASA_DROGOWEGO_DG_L_0_L_0_L_0')).toBe('pas');
    expect(classifyLayer('DRO_OGRANICZENIA_W_KORZYSTANIU_TUNEL_L_0_L_0_L_0')).toBe('czasowe');
    expect(classifyLayer('DZIALKI_L_0')).toBe('dzialki');
    expect(classifyLayer('DZIALKI_PRZED_L_0_L_0_L_0')).toBe('przed');
    expect(classifyLayer('NR_DZIALEK_PAS_T_0_T_0')).toBe('nr_pas');
    expect(classifyLayer('CZASOWE_ZAJECIE_T_0_T_0')).toBe('nr_czasowe');
    expect(classifyLayer('NR_JR_CZASOWE_T_0_T_0_T_0')).toBe('jr');
    expect(classifyLayer('TERYT_PAS_T_0_T_0_T_0')).toBe('teryt');
    expect(classifyLayer('NR_PRZED_PODZIALEM_T_0_T_0_T_0')).toBe('nr_przed');
    expect(classifyLayer('DRO_TERENWOD_LINIIKOLEJ_L_0')).toBe('inne');
  });
});

describe('parseDxf', () => {
  it('czyta LINE i TEXT z właściwych warstw, pomija BLOCKS', () => {
    const src = [
      '0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '8', '0', ...line('0', '0', '0', '1', '1'), '0', 'ENDBLK', '0', 'ENDSEC',
    ].join('\r\n') + '\r\n' + dxf([
      ...line('DZIALKI_L_0', '7568600.5', '5514300.25', '7568610.5', '5514310.25'),
      ...line('DRO_GR_PASA_DROGOWEGO_S19_L_0_L_0_L_0', '7568600', '5514300', '7568620', '5514300'),
      ...text('TERYT_PAS_T_0_T_0_T_0', '7568605', '5514305', '180202_2_0002_10030/1'),
    ]);
    const r = parseDxf(src);
    expect(r.layers.map((l) => l.kind).sort()).toEqual(['dzialki', 'pas', 'teryt']);
    const dz = r.layers.find((l) => l.kind === 'dzialki');
    expect(dz.lines).toEqual([[7568600.5, 5514300.25, 7568610.5, 5514310.25]]);
    const t = r.layers.find((l) => l.kind === 'teryt').texts[0];
    expect(t).toMatchObject({ x: 7568605, y: 5514305, text: '180202_2_0002_10030/1', h: 2.5 });
    expect(r.extent).toEqual([7568600, 5514300, 7568620, 5514310.25]);
    expect(r.stats.LINE).toBe(2);
  });

  it('obsługuje końce linii LF i wyrównanie tekstu (72/73 → punkt 11/21)', () => {
    const r = parseDxf(
      dxf([...text('NR_DZIALEK_PAS_T_0', '1', '2', '428/5', [' 72', '4', ' 11', '10', ' 21', '20', ' 50', '30'])], '\n'),
    );
    const t = r.layers[0].texts[0];
    expect(t).toMatchObject({ x: 10, y: 20, rot: 30, hAlign: 1, vAlign: 2 });
  });

  it('zamienia ARC na odcinki o promieniu r', () => {
    const r = parseDxf(dxf(['0', 'ARC', '8', 'DZIALKI_L_0', ' 10', '100', ' 20', '200', ' 40', '5', ' 50', '0', ' 51', '90']));
    const pts = r.layers[0].lines[0];
    expect(pts.length).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < pts.length; i += 2) expect(Math.hypot(pts[i] - 100, pts[i + 1] - 200)).toBeCloseTo(5, 6);
    expect(pts[0]).toBeCloseTo(105);
    expect(pts[pts.length - 1]).toBeCloseTo(205);
  });

  it('ARC przez 0° (np. 350° → 10°)', () => {
    const r = parseDxf(dxf(['0', 'ARC', '8', 'X', ' 10', '0', ' 20', '0', ' 40', '1', ' 50', '350', ' 51', '10']));
    const pts = r.layers[0].lines[0];
    // krótki łuk: wszystkie punkty po stronie +X
    for (let i = 0; i < pts.length; i += 2) expect(pts[i]).toBeGreaterThan(0.98);
  });

  it('LWPOLYLINE zamknięta i z wypukłością (półokrąg)', () => {
    const r = parseDxf(
      dxf(['0', 'LWPOLYLINE', '8', 'A', ' 90', '2', ' 70', '0', ' 10', '0', ' 20', '0', ' 42', '1', ' 10', '10', ' 20', '0']),
    );
    const pts = r.layers[0].lines[0];
    expect(pts.slice(0, 2)).toEqual([0, 0]);
    expect(pts.slice(-2)).toEqual([10, 0]);
    for (let i = 0; i < pts.length; i += 2) expect(Math.hypot(pts[i] - 5, pts[i + 1])).toBeCloseTo(5, 6);
    // bulge > 0 = łuk przeciwnie do wskazówek zegara: od (0,0) do (10,0) przechodzi przez y < 0
    expect(Math.min(...pts.filter((_, i) => i % 2 === 1))).toBeLessThan(-4.9);
  });

  it('POLYLINE/VERTEX/SEQEND (R12)', () => {
    const r = parseDxf(
      dxf([
        '0', 'POLYLINE', '8', 'P', ' 66', '1', ' 70', '1',
        '0', 'VERTEX', '8', 'P', ' 10', '0', ' 20', '0',
        '0', 'VERTEX', '8', 'P', ' 10', '1', ' 20', '0',
        '0', 'VERTEX', '8', 'P', ' 10', '1', ' 20', '1',
        '0', 'SEQEND', '8', 'P',
      ]),
    );
    expect(r.layers[0].lines[0]).toEqual([0, 0, 1, 0, 1, 1, 0, 0]);
  });

  it('MTEXT – formatowanie usuwane, kody 3 łączone', () => {
    const r = parseDxf(dxf(['0', 'MTEXT', '8', 'M', ' 10', '1', ' 20', '1', ' 40', '1', ' 71', '5', '  3', '{\\fArial;Ogro', '  1', 'dzenie\\Pnowe}']));
    expect(r.layers[0].texts[0]).toMatchObject({ text: 'Ogrodzenie nowe', hAlign: 1, vAlign: 2 });
  });

  it('pusty / bez sekcji ENTITIES', () => {
    expect(parseDxf('0\r\nEOF\r\n').layers).toEqual([]);
  });
});

describe('pomocnicze', () => {
  it('cleanText', () => {
    expect(cleanText('\\U+0141\\U+00F3d\\U+017A')).toBe('Łódź');
    expect(cleanText('90%%d')).toBe('90°');
  });
  it('decodeDxfBytes: UTF-8 i awaryjnie CP1250', () => {
    expect(decodeDxfBytes(new TextEncoder().encode('Łąka'))).toBe('Łąka');
    expect(decodeDxfBytes(new Uint8Array([0xa3, 0xb9, 0x6b, 0x61]))).toBe('Łąka');
  });
  it('guessCrs', () => {
    expect(guessCrs([7563627, 5508342, 7573572, 5521247])).toBe('EPSG:2178');
    expect(guessCrs([650000, 150000, 660000, 160000])).toBe('EPSG:2180');
    expect(guessCrs(null)).toBe(null);
  });
});

// Test na prawdziwym rysunku S-19 (kopia w test-dane/, poza repozytorium).
const sample = fileURLToPath(new URL('../test-dane/WarstwyOstateczne.DXF', import.meta.url));
describe.skipIf(!existsSync(sample))('WarstwyOstateczne.DXF (S-19)', () => {
  it('wczytuje wszystkie warstwy i rozpoznaje rodzaje', () => {
    const r = parseDxf(decodeDxfBytes(readFileSync(sample)));
    const by = (k) => r.layers.filter((l) => l.kind === k);
    expect(by('dzialki')[0].lines.length).toBe(53173 + 4);
    expect(by('pas').reduce((s, l) => s + l.lines.length, 0)).toBe(294 + 88 + 148 + 54 + 706);
    expect(by('czasowe').length).toBe(3);
    expect(by('teryt').reduce((s, l) => s + l.texts.length, 0)).toBe(813 + 927);
    expect(by('jr').reduce((s, l) => s + l.texts.length, 0)).toBe(813 + 927);
    expect(guessCrs(r.extent)).toBe('EPSG:2178');
    const jr = by('jr')[0].texts[0].text;
    expect(jr).toMatch(/^\d{6}_\d_\d{4}_G\d+$/);
  }, 60000);
});

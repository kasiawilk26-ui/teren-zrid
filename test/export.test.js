import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import {
  transliterate,
  encodeLatin1,
  preparePhotos,
  buildDxfR12,
  buildExportZip,
  buildExportZipBlob,
  photoRows,
  exportFileName,
} from '../src/lib/exporter.js';
import { parseDxf } from '../src/lib/dxf.js';
import { colName } from '../src/lib/xlsx.js';

const photos = [
  {
    id: 'b', date: '2026-11-28T10:05:00.000Z', parcel: '180202_2_0002_10030/1', e: 7568600.123, n: 5514300.456,
    heading: 45, description: 'Ogrodzenie z siatki, brama wjazdowa', hasImage: true, mime: 'image/jpeg',
    bytes: new Uint8Array([0xff, 0xd8, 1, 2, 3]), posSource: 'gps', accuracy: 4.2,
  },
  {
    id: 'a', date: '2026-11-28T09:00:00.000Z', parcel: '428/5', e: 7568650, n: 5514350, heading: null,
    description: 'Drzewa owocowe – śliwy', hasImage: false, externalName: 'DSC_0042', posSource: 'mapa',
  },
];
const notes = [
  { id: 'n1', date: '2026-11-28T11:00:00.000Z', parcel: '428/5', e: 7568660, n: 5514360, kind: 'drzewa', description: 'Żywopłot, ok. 20 m', posSource: 'mapa' },
];

describe('transliteracja i kodowanie', () => {
  it('polskie znaki → ASCII', () => {
    expect(transliterate('Zażółć gęślą jaźń ŁÓDŹ')).toBe('Zazolc gesla jazn LODZ');
    expect(transliterate('kąt 45°')).toBe('kat 45 st.');
    expect(transliterate('a\r\nb')).toBe('a b');
    expect(transliterate('✓ok')).toBe('?ok');
    expect(transliterate('brama – „żółta”…')).toBe('brama - "zolta"...');
  });
  it('latin1: jeden bajt na znak', () => {
    expect([...encodeLatin1('Aé€')]).toEqual([0x41, 0xe9, 0x3f]);
  });
});

describe('numeracja zdjęć', () => {
  it('Lp. wg daty, nazwa pliku z działką, zdjęcie z aparatu bez pliku', () => {
    const p = preparePhotos(photos);
    expect(p.map((x) => x.id)).toEqual(['a', 'b']);
    expect(p[0]).toMatchObject({ lp: 1, code: 'Z001', file: '', cameraName: 'DSC_0042' });
    expect(p[1]).toMatchObject({ lp: 2, code: 'Z002', file: 'Z002_180202_2_0002_10030-1.jpg' });
  });
  it('wiersze Excela: X = północ, Y = wschód, zaokrąglenie do cm', () => {
    const rows = photoRows(preparePhotos(photos));
    expect(rows[0].slice(0, 5)).toEqual(['Lp.', 'Działka', 'X (północ)', 'Y (wschód)', 'Kierunek [°]']);
    expect(rows[2][2]).toBe(5514300.46);
    expect(rows[2][3]).toBe(7568600.12);
    expect(rows[2][4]).toBe(45);
    expect(rows[2][7]).toBe('zdjecia/Z002_180202_2_0002_10030-1.jpg');
    expect(rows[1][7]).toBe('DSC_0042');
    expect(rows[1][8]).toBe('osobny aparat');
    expect(rows[1][11]).toBe('DSC_0042');
  });
});

describe('DXF R12', () => {
  const bytes = buildDxfR12(preparePhotos(photos), notes.map((n, i) => ({ ...n, code: 'N00' + (i + 1) })));
  const txt = new TextDecoder('latin1').decode(bytes);

  it('nagłówek AC1009, warstwy TEREN_*, tylko ASCII', () => {
    expect(txt).toContain('AC1009');
    expect(txt).toContain('TEREN_ZDJECIA');
    expect(txt).toContain('TEREN_NOTATKI');
    expect([...bytes].every((b) => b < 128)).toBe(true);
    expect(txt).toContain('Zywoplot, ok. 20 m');
    expect(txt.endsWith('EOF\r\n')).toBe(true);
  });

  it('da się wczytać z powrotem: punkty w tych samych współrzędnych, strzałka kierunku', () => {
    const r = parseDxf(txt);
    const z = r.layers.find((l) => l.name === 'TEREN_ZDJECIA');
    const n = r.layers.find((l) => l.name === 'TEREN_NOTATKI');
    expect(z.points).toEqual([7568650, 5514350, 7568600.123, 5514300.456]);
    expect(n.points).toEqual([7568660, 5514360]);
    // kierunek 45° → koniec strzałki na NE (wschód i północ rosną)
    const arrow = z.lines[0];
    expect(arrow[2] - arrow[0]).toBeCloseTo(arrow[3] - arrow[1], 2);
    expect(arrow[2]).toBeGreaterThan(arrow[0]);
    expect(z.texts.some((t) => t.text.includes('Z002') && t.text.includes('kier. 45'))).toBe(true);
  });
});

describe('kolor znacznika zdjęcia', () => {
  it('DXF: kod 62 z kolorem zdjęcia; notatki i zdjęcia bez koloru – kolor warstwy', () => {
    const ph = preparePhotos([{ ...photos[0], color: 'czerwony' }, photos[1]]);
    const txt = new TextDecoder('latin1').decode(buildDxfR12(ph, [{ ...notes[0], code: 'N001' }]));
    const ents = txt.split('ENTITIES')[1].split('\r\n  0\r\n');
    const red = ents.filter((e) => e.includes('TEREN_ZDJECIA') && /\r\n 62\r\n1\r\n/.test(e));
    expect(red.length).toBeGreaterThanOrEqual(5); // punkt, strzałka (3 linie), napisy
    expect(ents.filter((e) => e.includes('TEREN_NOTATKI') && e.includes('\r\n 62\r\n')).length).toBe(0);
  });
  it('Excel: kolumna Kolor', () => {
    const rows = photoRows(preparePhotos([{ ...photos[0], color: 'zielony' }, photos[1]]));
    expect(rows[0].at(-1)).toBe('Kolor');
    expect(rows[2].at(-1)).toBe('zielony');
    expect(rows[1].at(-1)).toBe('niebieski');
  });
});

describe('ZIP', () => {
  it('zawiera Excel, DXF, dane.json i zdjęcia o nazwach z Excela', () => {
    const { zip } = buildExportZip({ photos, notes, crs: 'EPSG:2178', drawingName: 'WarstwyOstateczne.DXF', now: new Date('2026-11-28T12:00:00Z') });
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(['dane.json', 'teren.dxf', 'teren.xlsx', 'zdjecia/Z002_180202_2_0002_10030-1.jpg']);
    expect([...files['zdjecia/Z002_180202_2_0002_10030-1.jpg']]).toEqual([0xff, 0xd8, 1, 2, 3]);

    const x = unzipSync(files['teren.xlsx']);
    const wb = strFromU8(x['xl/workbook.xml']);
    expect(wb).toContain('name="Zdjęcia"');
    expect(wb).toContain('name="Notatki"');
    const s1 = strFromU8(x['xl/worksheets/sheet1.xml']);
    expect(s1).toContain('zdjecia/Z002_180202_2_0002_10030-1.jpg');
    expect(s1).toContain('<v>5514300.46</v>');
    const s2 = strFromU8(x['xl/worksheets/sheet2.xml']);
    expect(s2).toContain('Żywopłot, ok. 20 m');
    expect(strFromU8(x['[Content_Types].xml'])).toContain('sheet3.xml');

    const json = JSON.parse(strFromU8(files['dane.json']));
    expect(json.photos).toHaveLength(2);
    expect(json.photos[1].bytes).toBeUndefined();
  });

  it('wersja strumieniowa (tablet) daje ten sam zestaw plików', async () => {
    const progress = [];
    const { blob } = await buildExportZipBlob({
      photos: photos.map(({ bytes, ...p }) => p),
      notes,
      crs: 'EPSG:2178',
      drawingName: 'x.dxf',
      getBytes: async (p) => (p.id === 'b' ? new Uint8Array([0xff, 0xd8, 9]) : null),
      onProgress: (d, t) => progress.push(`${d}/${t}`),
    });
    expect(blob.type).toBe('application/zip');
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(['dane.json', 'teren.dxf', 'teren.xlsx', 'zdjecia/Z002_180202_2_0002_10030-1.jpg']);
    expect([...files['zdjecia/Z002_180202_2_0002_10030-1.jpg']]).toEqual([0xff, 0xd8, 9]);
    expect(progress).toEqual(['1/1']);
  });

  it('nazwa pliku eksportu', () => {
    expect(exportFileName(new Date(2026, 10, 28, 9, 5))).toBe('teren_2026-11-28_0905.zip');
  });

  it('kolumny Excela', () => {
    expect(colName(0)).toBe('A');
    expect(colName(25)).toBe('Z');
    expect(colName(26)).toBe('AA');
  });
});

describe('pliki do maila (CSV + DXF jako TXT)', async () => {
  const { buildMailFiles, toCsv } = await import('../src/lib/exporter.js');
  it('CSV dla polskiego Excela', () => {
    const csv = toCsv([['Lp.', 'Opis', 'X'], [1, 'a; "b"', 5514300.46]]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('1;"a; ""b""";5514300,46');
  });
  it('trzy pliki z datą w nazwie, DXF w latin1', () => {
    const f = buildMailFiles({ photos, notes, now: new Date(2026, 10, 28, 9, 5) });
    expect(f.map((x) => x.name)).toEqual(['zdjecia_2026-11-28_0905.csv', 'notatki_2026-11-28_0905.csv', 'teren_2026-11-28_0905_dxf.txt']);
    expect(f[0].data).toContain('DSC_0042');
    expect(new TextDecoder('latin1').decode(f[2].data)).toContain('TEREN_ZDJECIA');
  });
});

describe('opis zdjęcia z notatki działki', async () => {
  const { withParcelDescriptions } = await import('../src/lib/exporter.js');
  it('bierze najnowszy opis z notatki tej działki; własny opis zdjęcia zostaje', () => {
    const ph = [{ id: 'a', parcel: '10/1' }, { id: 'b', parcel: '10/1', description: 'własny' }, { id: 'c', parcel: '20' }];
    const nt = [
      { parcel: '10/1', date: '2026-12-01', description: 'stary' },
      { parcel: '10/1', date: '2026-12-02', description: 'Ogród przydomowy, ogrodzenie z siatki.' },
    ];
    const out = withParcelDescriptions(ph, nt);
    expect(out.map((p) => p.description)).toEqual(['Ogród przydomowy, ogrodzenie z siatki.', 'własny', undefined]);
  });
});

describe('jedno zdjęcie – dwie działki', async () => {
  const { photoRowsFor, buildMailFiles } = await import('../src/lib/exporter.js');
  const { recordParcels, cleanExtraParcels } = await import('../src/lib/recordParcels.js');
  const ph = [{ id: 'x', date: '2026-12-06T09:00:00Z', parcel: '10/1', parcels2: ['10/2', '10/1', ' '], hasImage: false, externalName: 'DSC_0100', e: 1, n: 2 }];
  const nt = [
    { parcel: '10/1', date: '2026-12-06', description: 'Opis 10/1' },
    { parcel: '10/2', date: '2026-12-06', description: 'Opis 10/2' },
  ];
  it('działki wpisu bez pustych i powtórzeń', () => {
    expect(recordParcels(ph[0])).toEqual(['10/1', '10/2']);
    expect(cleanExtraParcels('10/1', ['10/1', '10/2', '10/2', ''])).toEqual(['10/2']);
  });
  it('Excel: wiersz dla każdej działki, ten sam numer, opis z notatki danej działki', () => {
    const rows = photoRows(photoRowsFor(ph, nt));
    expect(rows).toHaveLength(3);
    expect(rows.slice(1).map((r) => [r[0], r[1], r[5], r[7], r[12]])).toEqual([
      [1, '10/1', 'Opis 10/1', 'DSC_0100', '10/2'],
      [1, '10/2', 'Opis 10/2', 'DSC_0100', '10/1'],
    ]);
  });
  it('DXF: jeden punkt z obiema działkami w opisie; CSV z dwoma wierszami', () => {
    const f = buildMailFiles({ photos: ph, notes: nt });
    expect(new TextDecoder('latin1').decode(f[2].data)).toContain('dz. 10/1, 10/2');
    expect(f[0].data.trim().split('\r\n')).toHaveLength(3);
  });
});

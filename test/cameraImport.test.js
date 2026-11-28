import { describe, it, expect } from 'vitest';
import {
  parseExifDate,
  timeFromFileName,
  readExifTime,
  parseOffset,
  formatOffset,
  offsetFromClockPhoto,
  nameMatches,
  matchPhotos,
  buildPhotoRecords,
} from '../src/lib/cameraImport.js';
import { jpegWithExif } from './helpers/jpegExif.js';

const local = (y, mo, d, h, mi, s) => new Date(y, mo - 1, d, h, mi, s).getTime();

describe('godzina z EXIF', () => {
  it('czyta DateTimeOriginal (little i big endian)', async () => {
    expect(await readExifTime(jpegWithExif('2026:11:28 10:15:30'))).toBe(local(2026, 11, 28, 10, 15, 30));
    expect(await readExifTime(jpegWithExif('2026:11:28 23:59:01', { bigEndian: true }))).toBe(local(2026, 11, 28, 23, 59, 1));
  });
  it('awaryjnie CreateDate', async () => {
    expect(await readExifTime(jpegWithExif('2026:11:28 08:00:00', { tag: 0x9004 }))).toBe(local(2026, 11, 28, 8, 0, 0));
  });
  it('plik bez EXIF → null', async () => {
    expect(await readExifTime(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBe(null);
    expect(await readExifTime(new Uint8Array([1, 2, 3]))).toBe(null);
  });
  it('parseExifDate i nazwy plików', () => {
    expect(parseExifDate('2026:11:28 10:15:30')).toBe(local(2026, 11, 28, 10, 15, 30));
    expect(parseExifDate('0000:00:00 00:00:00')).toBe(null);
    expect(timeFromFileName('IMG_20261128_101530.jpg')).toBe(local(2026, 11, 28, 10, 15, 30));
    expect(timeFromFileName('PXL_20261128_101530123.jpg')).toBe(local(2026, 11, 28, 10, 15, 30));
    expect(timeFromFileName('2026-11-28 10.15.30.jpg')).toBe(local(2026, 11, 28, 10, 15, 30));
    expect(timeFromFileName('DSC_0042.JPG')).toBe(null);
  });
});

describe('zegar aparatu', () => {
  it('parseOffset', () => {
    expect(parseOffset('')).toBe(0);
    expect(parseOffset('75')).toBe(75);
    expect(parseOffset('-1:05')).toBe(-65);
    expect(parseOffset('0:02:10')).toBe(130);
    expect(parseOffset('+2 min')).toBe(120);
    expect(parseOffset('abc')).toBe(null);
    expect(formatOffset(-65)).toBe('-1:05');
    expect(formatOffset(3725)).toBe('+1:02:05');
  });
  it('ze zdjęcia ekranu tabletu', () => {
    // aparat zapisał 10:17:00, a na ekranie tabletu było 10:15:30 → aparat spieszy się 90 s
    expect(offsetFromClockPhoto(local(2026, 11, 28, 10, 17, 0), '10:15:30')).toBe(90);
    // przez północ: aparat 00:00:30, tablet 23:59:50
    expect(offsetFromClockPhoto(local(2026, 11, 29, 0, 0, 30), '23:59:50')).toBe(40);
    expect(offsetFromClockPhoto(local(2026, 11, 28, 10, 0, 0), 'zła')).toBe(null);
  });
});

describe('przypisanie do stanowisk', () => {
  const stations = [
    { id: 's1', date: new Date(local(2026, 11, 28, 10, 0, 0)).toISOString(), externalName: '' },
    { id: 's2', date: new Date(local(2026, 11, 28, 10, 20, 0)).toISOString(), externalName: '' },
    { id: 's3', date: new Date(local(2026, 11, 28, 11, 0, 0)).toISOString(), externalName: 'DSC_0099' },
  ];

  it('najbliższe w czasie, z poprawką zegara i limitem', async () => {
    // aparat spieszy się 2 min
    const files = {
      a: { name: 'DSC_0001.JPG', bytes: jpegWithExif('2026:11:28 10:03:00') }, // 10:01 → s1
      b: { name: 'DSC_0002.JPG', bytes: jpegWithExif('2026:11:28 10:21:30') }, // 10:19:30 → s2
      c: { name: 'DSC_0003.JPG', bytes: jpegWithExif('2026:11:28 13:00:00') }, // za daleko
      d: { name: 'DSC_0099.JPG', bytes: jpegWithExif('2026:11:28 15:00:00') }, // nazwa → s3
      e: { name: 'IMG_20261128_100500.jpg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) }, // bez EXIF, czas z nazwy (10:03) → s1
      f: { name: 'zdjecie.jpg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) }, // brak godziny
    };
    const photos = [];
    for (const [key, f] of Object.entries(files)) photos.push({ key, name: f.name, exifMs: await readExifTime(f.bytes) });
    const res = Object.fromEntries(matchPhotos(photos, stations, { offsetSec: 120, maxGapSec: 600 }).map((r) => [r.key, r]));
    expect(res.a).toMatchObject({ stationId: 's1', how: 'exif', diffSec: 60 });
    expect(res.b).toMatchObject({ stationId: 's2', how: 'exif', diffSec: -30 });
    expect(res.c).toMatchObject({ stationId: null, how: 'za daleko' });
    expect(res.d).toMatchObject({ stationId: 's3', how: 'nazwa' });
    expect(res.e).toMatchObject({ stationId: 's1', how: 'nazwa pliku (czas)', diffSec: 180 });
    expect(res.f).toMatchObject({ stationId: null, how: 'brak godziny' });
  });

  it('nazwy: sam numer i pełna nazwa', () => {
    expect(nameMatches('DSC_0042.JPG', '42')).toBe(true);
    expect(nameMatches('DSC_0042.JPG', '0042')).toBe(true);
    expect(nameMatches('DSC_0042.JPG', 'DSC_0042')).toBe(true);
    expect(nameMatches('DSC_0142.JPG', '42')).toBe(false);
    expect(nameMatches('DSC_0042.JPG', '')).toBe(false);
  });

  it('rekordy: same numery; pierwszy uzupełnia stanowisko, kolejne dostają nowe wpisy', () => {
    const st = [{ id: 's1', date: '2026-11-28T09:00:00.000Z', e: 1, n: 2, heading: 90, parcel: '10/1', description: 'brama', hasImage: false }];
    const files = { x: { name: 'DSC_0124.JPG' }, y: { name: 'DSC_0123.JPG' } };
    const asg = [
      { key: 'x', stationId: 's1', timeMs: Date.parse('2026-11-28T09:01:00Z') },
      { key: 'y', stationId: 's1', timeMs: Date.parse('2026-11-28T09:00:30Z') },
    ];
    let n = 0;
    const out = buildPhotoRecords(asg, files, st, () => 'new' + ++n);
    expect(out.map((r) => [r.id, r.externalName, r.date])).toEqual([
      ['s1', 'DSC_0123', '2026-11-28T09:00:30.000Z'],
      ['new1', 'DSC_0124', '2026-11-28T09:01:00.000Z'],
    ]);
    expect(out[1]).toMatchObject({ e: 1, n: 2, heading: 90, parcel: '10/1', description: 'brama', hasImage: false, stationId: 's1', originalName: 'DSC_0124.JPG' });
    expect(out.every((r) => !r.hasImage && !r.fileName)).toBe(true);
  });

  it('rekordy: przypisanie tylko do działki (w miejscu numeru) i zmiana działki na wierszu', () => {
    const st = [{ id: 's1', date: '2026-11-28T09:00:00.000Z', e: 1, n: 2, parcel: '10/1', externalName: 'DSC_0001', hasImage: false }];
    const files = { a: { name: 'DSC_0200.JPG' }, b: { name: 'DSC_0201.JPG' } };
    let n = 0;
    const out = buildPhotoRecords(
      [
        { key: 'a', stationId: null, parcel: '428/5', timeMs: null },
        { key: 'b', stationId: 's1', parcel: '10/2', timeMs: null },
      ],
      files,
      st,
      () => 'id' + ++n,
      (p) => (p === '428/5' ? [100, 200] : null),
    );
    const a = out.find((r) => r.externalName === 'DSC_0200');
    expect(a).toMatchObject({ parcel: '428/5', e: 100, n: 200, posSource: 'dzialka', hasImage: false });
    // stanowisko ma już numer DSC_0001 → nowy wpis, a nie nadpisanie
    const b = out.find((r) => r.externalName === 'DSC_0201');
    expect(b).toMatchObject({ stationId: 's1', parcel: '10/2', e: 1, n: 2 });
    expect(b.id).not.toBe('s1');
  });
});

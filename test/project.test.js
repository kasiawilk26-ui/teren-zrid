import { describe, it, expect } from 'vitest';
import { buildProjectZip, parseProjectZip, mergeRecords, projectFileName } from '../src/lib/project.js';
import { zipSync, strToU8 } from 'fflate';

describe('plik projektu', () => {
  const photos = [{ id: 'p1', externalName: 'DSC_0001', parcel: '10/1', hasImage: false }, { id: 'p2', hasImage: true, mime: 'image/jpeg' }];
  const notes = [{ id: 'n1', kind: 'drzewa' }];
  const settings = { colors: { dzialki: '#00e5ff' }, visibility: { DZIALKI_L_0: false }, areaNames: { k: { id: '428/5 (2)' } } };

  it('zapis i odczyt: wpisy, ustawienia, zdjęcia z tabletu', () => {
    const zip = buildProjectZip({ photos, notes, settings, drawingName: 'W.DXF', blobs: { p2: new Uint8Array([1, 2, 3]) } });
    const p = parseProjectZip(zip);
    expect(p.photos).toEqual(photos);
    expect(p.notes).toEqual(notes);
    expect(p.settings).toEqual(settings);
    expect(p.drawingName).toBe('W.DXF');
    expect([...p.blobs.p2]).toEqual([1, 2, 3]);
  });

  it('obcy plik → czytelny błąd', () => {
    expect(() => parseProjectZip(new Uint8Array([1, 2, 3]))).toThrow(/nie da się rozpakować/);
    expect(() => parseProjectZip(zipSync({ 'a.txt': strToU8('x') }))).toThrow(/projekt.json/);
  });

  it('łączenie wpisów po id', () => {
    const m = mergeRecords([{ id: 'a', v: 1 }, { id: 'b', v: 1 }], [{ id: 'b', v: 2 }, { id: 'c', v: 2 }]);
    expect(m).toEqual([{ id: 'a', v: 1 }, { id: 'b', v: 2 }, { id: 'c', v: 2 }]);
  });

  it('nazwa pliku', () => {
    expect(projectFileName(new Date(2026, 10, 28, 9, 5))).toBe('projekt_teren_2026-11-28_0905.zip');
  });
});

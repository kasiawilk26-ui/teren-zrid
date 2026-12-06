import { describe, it, expect } from 'vitest';
import { strToU8 } from 'fflate';
import { backupStatus } from '../src/lib/backupStatus.js';
import { parseProjectZip, buildProjectZip, PROJECT_FORMAT } from '../src/lib/project.js';

describe('stan kopii zapasowej', () => {
  const now = new Date(2026, 11, 6, 12, 0).getTime();
  const at = (min) => ({ at: new Date(now - min * 60000).toISOString(), kind: 'plik' });
  it('bez zmian – zielony, bez przypomnienia', () => {
    const s = backupStatus({ changes: 0, last: at(5) }, now);
    expect([s.level, s.due, s.short]).toEqual(['ok', false, '11:55 ✓']);
  });
  it('kilka zmian niedawno – pomarańczowy, bez przypomnienia', () => {
    const s = backupStatus({ changes: 3, last: at(10) }, now);
    expect([s.level, s.due, s.short]).toEqual(['warn', false, '11:50 · +3']);
  });
  it('przypomnienie po 20 zmianach albo po godzinie', () => {
    expect(backupStatus({ changes: 20, last: at(10) }, now).due).toBe(true);
    expect(backupStatus({ changes: 1, last: at(60) }, now).due).toBe(true);
    expect(backupStatus({ changes: 1, last: at(59) }, now).due).toBe(false);
  });
  it('brak jakiejkolwiek kopii – przypomnienie po 5 wpisach', () => {
    expect(backupStatus({ changes: 4, last: null }, now).due).toBe(false);
    const s = backupStatus({ changes: 5, last: null }, now);
    expect([s.due, s.level, s.short]).toEqual([true, 'danger', 'brak kopii · +5']);
  });
});

describe('wczytanie kopii', () => {
  const data = { format: PROJECT_FORMAT, savedAt: '2026-12-06T10:00:00Z', drawingName: 'x.dxf', settings: { crs: 'EPSG:2178' }, photos: [{ id: 'a', externalName: 'DSC_0001' }], notes: [] };
  it('kopia mailowa .txt (JSON, także z BOM)', () => {
    const r = parseProjectZip(strToU8('﻿' + JSON.stringify(data)));
    expect(r.photos[0].externalName).toBe('DSC_0001');
    expect(r.blobs).toEqual({});
  });
  it('urwany plik .txt – czytelny błąd', () => {
    expect(() => parseProjectZip(strToU8(JSON.stringify(data).slice(0, 40)))).toThrow(/uszkodzony/);
  });
  it('ZIP projektu nadal działa', () => {
    const r = parseProjectZip(buildProjectZip({ photos: data.photos, notes: [], settings: {}, blobs: { a: new Uint8Array([1, 2]) } }));
    expect([...r.blobs.a]).toEqual([1, 2]);
  });
});

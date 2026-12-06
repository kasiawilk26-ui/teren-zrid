// Plik projektu: kopia wszystkiego, co zebrane na tablecie (wpisy, zdjęcia z tabletu, ustawienia),
// do przeniesienia na inne urządzenie albo odtworzenia po wyczyszczeniu danych.
// Rysunek DXF nie jest kopiowany (duży) – zapisana jest tylko jego nazwa i układ.
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';

export const PROJECT_FORMAT = 'teren-zrid-projekt/1';

/** Ustawienia zapisywane w projekcie (klucze z kv „set:…”). */
export const PROJECT_SETTINGS = [
  'crs',
  'visibility',
  'colors',
  'base',
  'quickPhrases',
  'lastCameraNo',
  'photoSource',
  'areaNames',
  'layerPreset',
  'cameraOffset',
  'cameraGapMin',
];

/**
 * @param {{photos:Array, notes:Array, settings:object, drawingName?:string, blobs?:Record<string,Uint8Array>, now?:Date}} p
 * @returns {Uint8Array} ZIP: projekt.json + zdjecia/<id>.<ext>
 */
export function buildProjectZip({ photos, notes, settings, drawingName = '', blobs = {}, now = new Date() }) {
  const files = {
    'projekt.json': strToU8(
      JSON.stringify({ format: PROJECT_FORMAT, savedAt: now.toISOString(), drawingName, settings, photos, notes }, null, 1),
    ),
  };
  for (const [id, bytes] of Object.entries(blobs)) if (bytes) files[`zdjecia/${id}`] = [bytes, { level: 0 }];
  return zipSync(files, { level: 6 });
}

/** Odczyt pliku projektu (ZIP albo kopia mailowa .txt z JSON). Rzuca błąd, gdy to nie jest projekt Teren ZRID. */
export function parseProjectZip(bytes) {
  // kopia mailowa: sam projekt.json (zaczyna się od „{”, ewentualnie po BOM / spacjach)
  let i = 0;
  while (i < bytes.length && (bytes[i] === 0xef || bytes[i] === 0xbb || bytes[i] === 0xbf || bytes[i] <= 0x20)) i++;
  if (bytes[i] === 0x7b) {
    let data;
    try {
      data = JSON.parse(strFromU8(bytes.subarray(i)));
    } catch {
      throw new Error('Plik kopii jest uszkodzony (niepełny tekst).');
    }
    if (data.format !== PROJECT_FORMAT) throw new Error('Nieznany format kopii.');
    return { ...data, blobs: {} };
  }
  let files;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('To nie jest plik projektu (nie da się rozpakować).');
  }
  if (!files['projekt.json']) throw new Error('W pliku nie ma projekt.json – to nie jest projekt Teren ZRID.');
  const data = JSON.parse(strFromU8(files['projekt.json']));
  if (data.format !== PROJECT_FORMAT) throw new Error('Nieznany format projektu.');
  const blobs = {};
  for (const [name, b] of Object.entries(files)) if (name.startsWith('zdjecia/') && b.length) blobs[name.slice(8)] = b;
  return { ...data, blobs };
}

/** Łączy wpisy: wczytane zastępują istniejące o tym samym id, pozostałe zostają. */
export function mergeRecords(existing, incoming) {
  const m = new Map(existing.map((r) => [r.id, r]));
  for (const r of incoming) m.set(r.id, r);
  return [...m.values()];
}

export function projectFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `projekt_teren_${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.zip`;
}

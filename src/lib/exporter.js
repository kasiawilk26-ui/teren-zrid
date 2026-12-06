// Eksport do biura: ZIP z Excelem, DXF R12 i zdjęciami.
import { zipSync, strToU8, Zip, ZipPassThrough, ZipDeflate } from 'fflate';
import { buildXlsx } from './xlsx.js';
import { photoColor, DEFAULT_PHOTO_COLOR } from './palette.js';
import { recordParcels } from './recordParcels.js';

const PL = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z', Ą: 'A', Ć: 'C', Ę: 'E', Ł: 'L', Ń: 'N', Ó: 'O', Ś: 'S', Ź: 'Z', Ż: 'Z' };

/** Polskie (i inne) znaki → ASCII; bezpieczne dla latin1 i starszych programów. */
export function transliterate(s) {
  return String(s ?? '')
    .replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (c) => PL[c])
    .replace(/°/g, ' st.')
    .replace(/[‐-―−]/g, '-')
    .replace(/[“-‟«»]/g, '"')
    .replace(/[‘-‛]/g, "'")
    .replace(/…/g, '...')
    .replace(/[   ]/g, ' ')
    .replace(/[×]/g, 'x')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '?');
}

/** Kodowanie latin1 (ISO-8859-1): znak → bajt, spoza zakresu → '?'. */
export function encodeLatin1(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out[i] = c <= 0xff ? c : 0x3f;
  }
  return out;
}

const safeName = (s) =>
  transliterate(s)
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[-_.]+|[-_.]+$/g, '')
    .slice(0, 60);

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };

function extOf(photo) {
  if (photo.fileName) {
    const m = /\.([A-Za-z0-9]{2,5})$/.exec(photo.fileName);
    if (m) return m[1].toLowerCase();
  }
  return EXT[photo.mime] || 'jpg';
}

const byDate = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id));

/** Data ISO → „2026-11-28 14:05” (czas lokalny tabletu). */
export function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso ?? '');
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : '');

/**
 * Nadaje Lp. i nazwy plików zdjęć (wspólne dla Excela, DXF i folderu w ZIP).
 * Zdjęcia z tabletu: Z001_<działka>.jpg; z osobnego aparatu – nazwa wpisana ręcznie.
 */
export function preparePhotos(photos) {
  const used = new Set();
  return [...photos].sort(byDate).map((p, i) => {
    const lp = i + 1;
    const code = 'Z' + String(lp).padStart(3, '0');
    let file = '';
    if (p.hasImage) {
      const base = code + (p.parcel ? '_' + safeName(p.parcel) : '');
      file = `${base}.${extOf(p)}`;
      let k = 2;
      while (used.has(file.toLowerCase())) file = `${base}_${k++}.${extOf(p)}`;
      used.add(file.toLowerCase());
    }
    return { ...p, lp, code, file, cameraName: p.hasImage ? '' : p.externalName || '' };
  });
}

export function prepareNotes(notes) {
  return [...notes].sort(byDate).map((n, i) => ({ ...n, lp: i + 1, code: 'N' + String(i + 1).padStart(3, '0') }));
}

const POS = { gps: 'GPS', mapa: 'wskazane na mapie', dzialka: 'przy numerze działki', naroznik: 'narożnik działki' };

export function photoRows(photos) {
  const head = ['Lp.', 'Działka', 'X (północ)', 'Y (wschód)', 'Kierunek [°]', 'Opis', 'Data', 'Plik zdjęcia', 'Źródło zdjęcia', 'Położenie', 'Dokładność GPS [m]', 'Plik z aparatu', 'Także działki', 'Kolor'];
  return [
    head,
    ...photos.map((p) => [
      p.lp,
      p.parcel || '',
      round2(p.n),
      round2(p.e),
      Number.isFinite(p.heading) ? Math.round(p.heading) : '',
      p.description || '',
      fmtDate(p.date),
      p.file ? `zdjecia/${p.file}` : p.cameraName,
      p.hasImage ? (p.originalName ? 'osobny aparat (plik)' : 'tablet') : 'osobny aparat',
      POS[p.posSource] || '',
      Number.isFinite(p.accuracy) ? Math.round(p.accuracy * 10) / 10 : '',
      p.originalName || (p.hasImage ? '' : p.cameraName),
      (p.others || []).join(', '),
      p.color || DEFAULT_PHOTO_COLOR.key,
    ]),
  ];
}

export function noteRows(notes) {
  const head = ['Lp.', 'Działka', 'X (północ)', 'Y (wschód)', 'Rodzaj', 'Opis', 'Data', 'Położenie', 'Dokładność GPS [m]'];
  return [
    head,
    ...notes.map((n) => [
      n.lp,
      n.parcel || '',
      round2(n.n),
      round2(n.e),
      n.kind || '',
      n.description || '',
      fmtDate(n.date),
      POS[n.posSource] || '',
      Number.isFinite(n.accuracy) ? Math.round(n.accuracy * 10) / 10 : '',
    ]),
  ];
}

// ---------------- DXF R12 ----------------

const LAYER_PHOTOS = 'TEREN_ZDJECIA';
const LAYER_NOTES = 'TEREN_NOTATKI';

function dxfNum(v) {
  return Number.isFinite(v) ? (Math.round(v * 1000) / 1000).toFixed(3) : '0.000';
}

/**
 * DXF R12 (AC1009): punkty + napisy; dla zdjęć dodatkowo kreska w kierunku zdjęcia.
 * Kod 10 = wschód, 20 = północ (tak jak w rysunku wejściowym). Tekst w ASCII/latin1.
 */
export function buildDxfR12(photos, notes, { textHeight = 1.0, arrowLength = 6 } = {}) {
  const out = [];
  const w = (code, value) => out.push(String(code).padStart(3, ' '), String(value));
  const all = [...photos, ...notes].filter((r) => Number.isFinite(r.e) && Number.isFinite(r.n));
  const ext = all.length
    ? [Math.min(...all.map((r) => r.e)), Math.min(...all.map((r) => r.n)), Math.max(...all.map((r) => r.e)), Math.max(...all.map((r) => r.n))]
    : [0, 0, 0, 0];

  w(0, 'SECTION'); w(2, 'HEADER');
  w(9, '$ACADVER'); w(1, 'AC1009');
  w(9, '$DWGCODEPAGE'); w(3, 'ANSI_1252');
  w(9, '$INSBASE'); w(10, '0.0'); w(20, '0.0'); w(30, '0.0');
  w(9, '$EXTMIN'); w(10, dxfNum(ext[0])); w(20, dxfNum(ext[1])); w(30, '0.0');
  w(9, '$EXTMAX'); w(10, dxfNum(ext[2])); w(20, dxfNum(ext[3])); w(30, '0.0');
  w(0, 'ENDSEC');

  w(0, 'SECTION'); w(2, 'TABLES');
  w(0, 'TABLE'); w(2, 'LTYPE'); w(70, 1);
  w(0, 'LTYPE'); w(2, 'CONTINUOUS'); w(70, 0); w(3, 'Solid line'); w(72, 65); w(73, 0); w(40, '0.0');
  w(0, 'ENDTAB');
  w(0, 'TABLE'); w(2, 'LAYER'); w(70, 3);
  for (const [name, color] of [['0', 7], [LAYER_PHOTOS, 5], [LAYER_NOTES, 6]]) {
    w(0, 'LAYER'); w(2, name); w(70, 0); w(62, color); w(6, 'CONTINUOUS');
  }
  w(0, 'ENDTAB');
  w(0, 'TABLE'); w(2, 'STYLE'); w(70, 1);
  w(0, 'STYLE'); w(2, 'STANDARD'); w(70, 0); w(40, '0.0'); w(41, '1.0'); w(50, '0.0'); w(71, 0); w(42, '1.0'); w(3, 'txt'); w(4, '');
  w(0, 'ENDTAB');
  w(0, 'ENDSEC');

  w(0, 'SECTION'); w(2, 'ENTITIES');
  // kolor pojedynczego zdjęcia (DXF kod 62); bez koloru = kolor warstwy
  let curColor = null;
  const col = () => curColor && w(62, curColor);
  const point = (layer, e, n) => {
    w(0, 'POINT'); w(8, layer); col(); w(10, dxfNum(e)); w(20, dxfNum(n)); w(30, '0.0');
  };
  const text = (layer, e, n, s, h = textHeight) => {
    const t = transliterate(s).slice(0, 250);
    if (!t.trim()) return;
    w(0, 'TEXT'); w(8, layer); col(); w(10, dxfNum(e)); w(20, dxfNum(n)); w(30, '0.0'); w(40, dxfNum(h)); w(1, t);
  };
  const line = (layer, e1, n1, e2, n2) => {
    w(0, 'LINE'); w(8, layer); col();
    w(10, dxfNum(e1)); w(20, dxfNum(n1)); w(30, '0.0');
    w(11, dxfNum(e2)); w(21, dxfNum(n2)); w(31, '0.0');
  };

  for (const p of photos) {
    curColor = photoColor(p.color)?.aci ?? null;
    if (!Number.isFinite(p.e) || !Number.isFinite(p.n)) continue;
    point(LAYER_PHOTOS, p.e, p.n);
    if (Number.isFinite(p.heading)) {
      const a = (p.heading * Math.PI) / 180;
      const e2 = p.e + arrowLength * Math.sin(a);
      const n2 = p.n + arrowLength * Math.cos(a);
      line(LAYER_PHOTOS, p.e, p.n, e2, n2);
      // grot strzałki
      for (const da of [150, -150]) {
        const b = ((p.heading + da) * Math.PI) / 180;
        line(LAYER_PHOTOS, e2, n2, e2 + 1.2 * Math.sin(b), n2 + 1.2 * Math.cos(b));
      }
    }
    const head = [p.code, p.file || p.cameraName, recordParcels(p).length ? 'dz. ' + recordParcels(p).join(', ') : '', Number.isFinite(p.heading) ? `kier. ${Math.round(p.heading)}` : '']
      .filter(Boolean)
      .join(' ');
    text(LAYER_PHOTOS, p.e + 0.8, p.n + 0.3, head);
    if (p.description) text(LAYER_PHOTOS, p.e + 0.8, p.n - textHeight * 1.2, p.description, textHeight * 0.8);
  }
  curColor = null;
  for (const n of notes) {
    if (!Number.isFinite(n.e) || !Number.isFinite(n.n)) continue;
    point(LAYER_NOTES, n.e, n.n);
    const head = [n.code, n.kind, n.parcel ? 'dz. ' + n.parcel : ''].filter(Boolean).join(' ');
    text(LAYER_NOTES, n.e + 0.8, n.n + 0.3, head);
    if (n.description) text(LAYER_NOTES, n.e + 0.8, n.n - textHeight * 1.2, n.description, textHeight * 0.8);
  }
  w(0, 'ENDSEC');
  w(0, 'EOF');
  return encodeLatin1(out.join('\r\n') + '\r\n');
}

/**
 * Buduje cały ZIP.
 * @param {object} p
 * @param {Array} p.photos  rekordy zdjęć; zdjęcia z tabletu mają `bytes` (Uint8Array) i hasImage=true
 * @param {Array} p.notes
 * @param {string} p.crs    układ rysunku
 * @param {string} p.drawingName nazwa wczytanego DXF
 * @param {Date}   [p.now]
 */
export function buildExportZip(opts) {
  const { files, photos: ph, notes: nt } = buildExportFiles(opts);
  for (const p of ph) {
    if (p.file && p.bytes) files[`zdjecia/${p.file}`] = [p.bytes, { level: 0 }];
  }
  return { zip: zipSync(files, { level: 6 }), photos: ph, notes: nt };
}

/**
 * Wersja strumieniowa dla tabletu: zdjęcia czytane po jednym (getBytes), wynik jako Blob
 * składany z kawałków – nie trzyma wszystkich zdjęć naraz w pamięci.
 * @param {object} opts jak buildExportZip, plus getBytes(photo) → Promise<Uint8Array|null>
 */
export async function buildExportZipBlob({ getBytes, onProgress, ...opts }) {
  const { files, photos: ph, notes: nt } = buildExportFiles(opts);
  const parts = [];
  let err = null;
  const zip = new Zip((e, chunk) => {
    if (e) err = e;
    else if (chunk && chunk.length) parts.push(new Blob([chunk]));
  });
  for (const [name, val] of Object.entries(files)) {
    const [data, o] = Array.isArray(val) ? val : [val, { level: 6 }];
    const entry = o.level === 0 ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 6 });
    zip.add(entry);
    entry.push(data, true);
  }
  const withImg = ph.filter((p) => p.file);
  let done = 0;
  for (const p of withImg) {
    const bytes = await getBytes(p);
    if (bytes) {
      const entry = new ZipPassThrough(`zdjecia/${p.file}`);
      zip.add(entry);
      entry.push(bytes, true);
    }
    onProgress?.(++done, withImg.length);
  }
  zip.end();
  if (err) throw err;
  return { blob: new Blob(parts, { type: 'application/zip' }), photos: ph, notes: nt };
}

function buildExportFiles({ photos, notes, crs, drawingName, now = new Date() }) {
  const ph = preparePhotos(withParcelDescriptions(photos, notes));
  const nt = prepareNotes(notes);
  const xlsx = buildXlsx([
    { name: 'Zdjęcia', rows: photoRows(photoRowsFor(photos, notes)), widths: [6, 28, 13, 13, 11, 40, 17, 32, 16, 18, 12, 22, 22, 12] },
    { name: 'Notatki', rows: noteRows(nt), widths: [6, 28, 13, 13, 14, 50, 17, 18, 12] },
    {
      name: 'Info',
      rows: [
        ['Pole', 'Wartość'],
        ['Układ współrzędnych', crs],
        ['Rysunek', drawingName || ''],
        ['Data eksportu', fmtDate(now.toISOString())],
        ['Zdjęć', ph.length],
        ['Notatek', nt.length],
        ['Uwagi', 'X = północ, Y = wschód (konwencja geodezyjna). W DXF: kod 10 = wschód, kod 20 = północ.'],
      ],
      widths: [22, 80],
    },
  ]);
  const files = {
    'teren.xlsx': [xlsx, { level: 0 }],
    'teren.dxf': buildDxfR12(ph, nt),
    'dane.json': strToU8(
      JSON.stringify(
        {
          format: 'teren-zrid/1',
          crs,
          drawingName,
          exported: now.toISOString(),
          photos: ph.map(({ bytes, ...r }) => r),
          notes: nt,
        },
        null,
        1,
      ),
    ),
  };
  return { files, photos: ph, notes: nt };
}

export function exportFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `teren_${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.zip`;
}

// ---------------- CSV (do udostępnienia mailem – Chrome pozwala dołączać tylko CSV/TXT) ----------------

/** CSV dla polskiego Excela: separator „;”, przecinek dziesiętny, BOM UTF-8. */
export function toCsv(rows) {
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v).replace('.', ',');
    const s = String(v);
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

/**
 * Pliki do maila: zdjecia.csv, notatki.csv i DXF z końcówką .txt (w biurze zmień na .dxf).
 * @returns {Array<{name:string, type:string, data:Uint8Array|string}>}
 */
export function buildMailFiles({ photos, notes, now = new Date() }) {
  const ph = preparePhotos(withParcelDescriptions(photos, notes));
  const nt = prepareNotes(notes);
  const stamp = exportFileName(now).replace(/^teren_|\.zip$/g, '');
  return [
    { name: `zdjecia_${stamp}.csv`, type: 'text/csv', data: toCsv(photoRows(photoRowsFor(photos, notes))) },
    { name: `notatki_${stamp}.csv`, type: 'text/csv', data: toCsv(noteRows(nt)) },
    { name: `teren_${stamp}_dxf.txt`, type: 'text/plain', data: buildDxfR12(ph, nt) },
  ];
}

/**
 * Opis zdjęcia = opis działki z notatki (opis wpisuje się raz w notatce działki, nie przy każdym zdjęciu).
 * Zdjęcie z własnym, wcześniej wpisanym opisem zachowuje go. Bierze najnowszą notatkę z opisem dla tej działki.
 */
export function withParcelDescriptions(photos, notes = []) {
  const byParcel = new Map();
  for (const n of [...notes].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    const k = String(n.parcel || '').trim();
    if (k && n.description) byParcel.set(k, n.description);
  }
  return photos.map((p) => (p.description || !byParcel.has(String(p.parcel || '').trim()) ? p : { ...p, description: byParcel.get(String(p.parcel).trim()) }));
}

/**
 * Zdjęcie z kilkoma działkami → osobny wiersz dla każdej działki (ten sam Lp. i numer zdjęcia),
 * żeby w raporcie każda działka miała swoje zdjęcia i swój opis. others – pozostałe działki tego zdjęcia.
 */
export function splitByParcel(photos) {
  const out = [];
  for (const p of photos) {
    const all = recordParcels(p);
    if (all.length < 2) out.push(p);
    else for (const x of all) out.push({ ...p, parcel: x, others: all.filter((y) => y !== x) });
  }
  return out;
}

/** Wiersze arkusza Zdjęcia: numeracja jak w całym eksporcie, opis z notatki właściwej działki. */
export function photoRowsFor(photos, notes = []) {
  return withParcelDescriptions(splitByParcel(preparePhotos(photos)), notes);
}

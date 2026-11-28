// Zdjęcia z osobnego aparatu połączonego z tabletem (aplikacja producenta przesyła je do galerii):
// aplikacja czyta z plików TYLKO nazwę (numer zdjęcia) i godzinę z EXIF – zawartości zdjęć nie zapisuje.
// Stanowisko = wpis zdjęcia „z osobnego aparatu”: punkt, kierunek, działka, opis, godzina.
import exifr from 'exifr';

/** 'YYYY:MM:DD HH:MM:SS' (EXIF, czas lokalny aparatu) → ms. */
export function parseExifDate(s) {
  if (s instanceof Date) return s.getTime();
  const m = /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(s ?? '').trim());
  if (!m) return null;
  const [y, mo, d, h, mi, se] = m.slice(1).map(Number);
  if (y < 1990 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return new Date(y, mo - 1, d, h, mi, se).getTime();
}

/** Godzina z nazwy pliku, np. IMG_20261128_172005.jpg, PXL_20261128_172005123.jpg, 2026-11-28 17.20.05.jpg */
export function timeFromFileName(name) {
  const m = /(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)[ _T-]?(\d\d)[-_.:]?(\d\d)[-_.:]?(\d\d)/.exec(String(name || ''));
  if (!m) return null;
  const [y, mo, d, h, mi, se] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
  return new Date(y, mo - 1, d, h, mi, se).getTime();
}

/** Godzina zrobienia zdjęcia z EXIF (DateTimeOriginal → CreateDate → ModifyDate) albo null. */
export async function readExifTime(input) {
  try {
    const t = await exifr.parse(input, {
      tiff: true,
      exif: true,
      gps: false,
      interop: false,
      ifd1: false,
      pick: ['DateTimeOriginal', 'CreateDate', 'ModifyDate'],
      reviveValues: false,
    });
    if (!t) return null;
    return parseExifDate(t.DateTimeOriginal) ?? parseExifDate(t.CreateDate) ?? parseExifDate(t.ModifyDate);
  } catch {
    return null;
  }
}

/**
 * Przesunięcie zegara aparatu względem tabletu, w sekundach (dodatnie = aparat się spieszy).
 * Wpis: „-1:05” (min:s), „0:02:10” (godz:min:s), „75” (s), „+2 min”.
 */
export function parseOffset(text) {
  const s = String(text ?? '').trim().replace(',', '.');
  if (!s) return 0;
  const m = /^([+\-−])?\s*(.*)$/.exec(s);
  const sign = m[1] === '-' || m[1] === '−' ? -1 : 1;
  let body = m[2].trim();
  let unit = 1;
  const u = /\s*(s|sek|min|h|godz)\.?$/i.exec(body);
  if (u) {
    unit = /^min/i.test(u[1]) ? 60 : /^(h|godz)/i.test(u[1]) ? 3600 : 1;
    body = body.slice(0, u.index).trim();
  }
  const parts = body.split(':');
  if (parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  const nums = parts.map(Number);
  let sec;
  if (nums.length === 1) sec = nums[0] * unit;
  else if (nums.length === 2) sec = nums[0] * 60 + nums[1];
  else if (nums.length === 3) sec = nums[0] * 3600 + nums[1] * 60 + nums[2];
  else return null;
  return sign * Math.round(sec);
}

export function formatOffset(sec) {
  if (!Number.isFinite(sec) || sec === 0) return '0';
  const a = Math.abs(sec);
  const h = Math.floor(a / 3600);
  const m = Math.floor((a % 3600) / 60);
  const s = a % 60;
  const p = (n) => String(n).padStart(2, '0');
  return (sec < 0 ? '-' : '+') + (h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`);
}

/**
 * Przesunięcie z „zdjęcia zegara”: aparat sfotografował ekran tabletu pokazujący godzinę `shown` (GG:MM:SS).
 * Wynik w sekundach (czas aparatu − czas tabletu), sprowadzony do ±12 h.
 */
export function offsetFromClockPhoto(exifMs, shown) {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(shown || '').trim());
  if (!m || !Number.isFinite(exifMs)) return null;
  const d = new Date(exifMs);
  const tablet = new Date(d.getFullYear(), d.getMonth(), d.getDate(), +m[1], +m[2], +(m[3] || 0)).getTime();
  let diff = Math.round((exifMs - tablet) / 1000);
  if (diff > 43200) diff -= 86400;
  if (diff < -43200) diff += 86400;
  return diff;
}

const base = (n) =>
  String(n || '')
    .replace(/\.[A-Za-z0-9]{2,5}$/, '')
    .trim()
    .toLowerCase();

/** Czy nazwa pliku pasuje do numeru zdjęcia wpisanego przy stanowisku (np. „0042” ↔ DSC_0042.JPG). */
export function nameMatches(fileName, externalName) {
  const f = base(fileName);
  const e = base(externalName);
  if (!f || !e) return false;
  if (f === e) return true;
  if (/^\d+$/.test(e)) {
    // sam numer: musi być końcowym numerem w nazwie pliku
    const num = /(\d+)$/.exec(f);
    return !!num && Number(num[1]) === Number(e);
  }
  return f.endsWith(e) || e.endsWith(f);
}

/**
 * Przypisuje zdjęcia do stanowisk.
 * @param {Array<{key:string, name:string, exifMs:number|null}>} photos
 * @param {Array<{id:string, date:string, externalName?:string}>} stations
 * @param {{offsetSec?:number, maxGapSec?:number}} opts
 * @returns {Array<{key, stationId:string|null, how:string, timeMs:number|null, diffSec:number|null}>}
 *   how: 'nazwa' | 'exif' | 'nazwa pliku (czas)' | 'za daleko' | 'brak godziny'
 */
export function matchPhotos(photos, stations, { offsetSec = 0, maxGapSec = 600 } = {}) {
  const st = stations
    .map((s) => ({ id: s.id, ms: new Date(s.date).getTime(), externalName: s.externalName || '' }))
    .filter((s) => Number.isFinite(s.ms));
  return photos.map((p) => {
    const named = st.find((s) => s.externalName && nameMatches(p.name, s.externalName));
    const fromName = p.exifMs == null ? timeFromFileName(p.name) : null;
    const raw = p.exifMs ?? fromName;
    const timeMs = raw == null ? null : raw - offsetSec * 1000;
    if (named) {
      return { key: p.key, stationId: named.id, how: 'nazwa', timeMs, diffSec: timeMs == null ? null : Math.round((timeMs - named.ms) / 1000) };
    }
    if (timeMs == null) return { key: p.key, stationId: null, how: 'brak godziny', timeMs: null, diffSec: null };
    let best = null;
    for (const s of st) {
      const d = Math.abs(timeMs - s.ms);
      if (!best || d < best.d) best = { s, d };
    }
    if (!best) return { key: p.key, stationId: null, how: 'brak stanowisk', timeMs, diffSec: null };
    const diffSec = Math.round((timeMs - best.s.ms) / 1000);
    if (best.d > maxGapSec * 1000) return { key: p.key, stationId: null, how: 'za daleko', timeMs, diffSec };
    return { key: p.key, stationId: best.s.id, how: p.exifMs != null ? 'exif' : 'nazwa pliku (czas)', timeMs, diffSec };
  });
}

/** Numer zdjęcia z nazwy pliku: „DSC_0123.JPG” → „DSC_0123”. */
export function photoNumber(fileName) {
  return String(fileName || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').trim();
}

/**
 * Z przypisań buduje wpisy zdjęć – tylko NUMERY (nazwy plików), bez zawartości zdjęć.
 * Przypisanie do stanowiska: pierwszy numer uzupełnia wpis stanowiska, kolejne dostają nowe wpisy
 * z tym samym punktem, kierunkiem, działką i opisem. Przypisanie tylko do działki: wpis w miejscu numeru działki.
 * @param {Array<{key, stationId:string|null, parcel?:string, timeMs:number|null}>} assignments
 * @param {Record<string,{name:string}>} files
 * @param {Array} stations  wpisy „osobny aparat” bez pliku
 * @param {() => string} newId
 * @param {(parcel:string) => number[]|null} [parcelLoc]  położenie numeru działki na rysunku
 * @returns {Array<object>} rekordy do zapisu
 */
export function buildPhotoRecords(assignments, files, stations, newId, parcelLoc = () => null) {
  const groups = new Map();
  for (const a of assignments) {
    const parcel = (a.parcel || '').trim();
    const k = a.stationId ? 's:' + a.stationId : parcel ? 'p:' + parcel : null;
    if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ ...a, parcel });
  }
  const now = new Date().toISOString();
  const out = [];
  for (const [k, list] of groups) {
    list.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0) || String(files[a.key].name).localeCompare(String(files[b.key].name)));
    const s = k.startsWith('s:') ? stations.find((x) => x.id === k.slice(2)) : null;
    if (k.startsWith('s:') && !s) continue;
    // Stanowisko z już wpisanym numerem zachowuje go – wtedy wszystkie numery idą do nowych wpisów.
    let reuseStation = !!s && !s.externalName;
    for (const a of list) {
      const f = files[a.key];
      const date = a.timeMs != null ? new Date(a.timeMs).toISOString() : s ? s.date : now;
      const common = {
        date,
        hasImage: false,
        externalName: photoNumber(f.name),
        originalName: f.name,
        fileName: '',
        mime: '',
        updated: now,
      };
      if (s) {
        const id = reuseStation ? s.id : newId();
        reuseStation = false;
        out.push({ ...s, ...common, id, stationId: s.id, stationDate: s.stationDate || s.date, parcel: a.parcel || s.parcel || '' });
      } else {
        const loc = parcelLoc(a.parcel);
        out.push({
          ...common,
          id: newId(),
          parcel: a.parcel,
          e: loc ? loc[0] : null,
          n: loc ? loc[1] : null,
          posSource: loc ? 'dzialka' : '',
          accuracy: null,
          heading: null,
          description: '',
        });
      }
    }
  }
  return out;
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelHead } from './common.jsx';
import {
  readExifTime,
  matchPhotos,
  buildPhotoRecords,
  parseOffset,
  formatOffset,
  offsetFromClockPhoto,
  photoNumber,
} from '../lib/cameraImport.js';
import { parcelLocation } from '../lib/geo.js';
import { getSetting, setSetting, newId } from '../lib/store.js';

const hhmmss = (ms) => {
  if (ms == null) return '—';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/** Pełnoekranowy zegar tabletu – do sfotografowania aparatem (poprawka zegara). */
export function ClockOverlay({ onClose }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  const d = new Date(now);
  return (
    <div className="clock-overlay" onClick={onClose}>
      <div className="clock-time">{hhmmss(now)}</div>
      <div className="clock-date">{d.toLocaleDateString('pl-PL')}</div>
      <div className="clock-hint">Zrób aparatem zdjęcie tego ekranu. Dotknij, aby zamknąć.</div>
    </div>
  );
}

const baseName = (n) =>
  String(n || '')
    .replace(/\.[A-Za-z0-9]{2,5}$/, '')
    .trim()
    .toLowerCase();

/** Stanowiska do dopasowania: wpisy „osobny aparat” bez pliku, bez kopii utworzonych przy przypisaniu. */
export function stationRecords(photos) {
  return photos
    .filter((p) => !p.hasImage && (p.stationId ? p.stationId === p.id : !p.originalName))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export function CameraImportPanel({ photos, labels, drawing, parcelIds, onImported, say, onClose }) {
  const [offsetText, setOffsetText] = useState('0');
  const [gapMin, setGapMin] = useState('10');
  const [items, setItems] = useState([]); // {key, name, exifMs, known}
  const [manual, setManual] = useState({}); // key → stationId | '' (bez stanowiska)
  const [manualParcel, setManualParcel] = useState({}); // key → działka wpisana ręcznie
  const [clockKeys, setClockKeys] = useState(new Set());
  const [busy, setBusy] = useState('');
  const [showClock, setShowClock] = useState(false);
  const inp = useRef(null);

  useEffect(() => {
    getSetting('cameraOffset', '0').then(setOffsetText);
    getSetting('cameraGapMin', '10').then(setGapMin);
  }, []);

  const offsetSec = parseOffset(offsetText);
  const stations = useMemo(() => stationRecords(photos), [photos]);
  const knownNames = useMemo(() => {
    const s = new Set();
    for (const p of photos) if (p.originalName) s.add(baseName(p.originalName));
    return s;
  }, [photos]);

  const auto = useMemo(() => {
    const list = items.filter((i) => !clockKeys.has(i.key) && !i.known);
    const res = matchPhotos(list, stations, { offsetSec: offsetSec ?? 0, maxGapSec: (parseFloat(gapMin) || 10) * 60 });
    return Object.fromEntries(res.map((r) => [r.key, r]));
  }, [items, stations, offsetSec, gapMin, clockKeys]);

  const stationOf = (key) => (key in manual ? manual[key] || null : auto[key]?.stationId || null);
  const parcelOf = (key) => {
    if (key in manualParcel) return manualParcel[key];
    const s = stations.find((x) => x.id === stationOf(key));
    return s?.parcel || '';
  };
  const active = items.filter((i) => !clockKeys.has(i.key));
  const assignedCount = active.filter((i) => stationOf(i.key) || parcelOf(i.key).trim()).length;

  const onFiles = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy(`Odczytuję numery i godziny (${files.length})…`);
    const next = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      // Z pliku czytamy tylko nazwę i nagłówek EXIF (godzinę). Zdjęcie nie jest kopiowane ani zapisywane.
      next.push({
        key: `${f.name}|${f.size}|${f.lastModified}`,
        name: f.name,
        exifMs: await readExifTime(f),
        known: knownNames.has(baseName(f.name)),
      });
      if (i % 10 === 9) setBusy(`Odczytuję: ${i + 1} / ${files.length}`);
    }
    next.sort((a, b) => (a.exifMs ?? Infinity) - (b.exifMs ?? Infinity) || a.name.localeCompare(b.name, 'pl', { numeric: true }));
    setItems(next);
    setManual({});
    setManualParcel({});
    setClockKeys(new Set());
    setBusy('');
  };

  const saveOffset = (t) => {
    setOffsetText(t);
    setSetting('cameraOffset', t);
  };

  const markClock = (it) => {
    if (it.exifMs == null) return say('To zdjęcie nie ma godziny w EXIF – wpisz różnicę ręcznie.');
    const shown = prompt('Jaką godzinę tabletu widać na zdjęciu? (GG:MM:SS)', hhmmss(it.exifMs));
    if (shown == null) return;
    const off = offsetFromClockPhoto(it.exifMs, shown);
    if (off == null) return say('Wpisz godzinę w postaci GG:MM:SS, np. 10:15:30.');
    saveOffset(formatOffset(off));
    setClockKeys(new Set([...clockKeys, it.key]));
    say(off === 0 ? 'Zegar aparatu zgodny z tabletem.' : `Aparat ${off > 0 ? 'spieszy się' : 'późni się'} o ${formatOffset(Math.abs(off)).slice(1)}.`);
  };

  const save = async () => {
    const assignments = active
      .map((i) => ({ key: i.key, stationId: stationOf(i.key), parcel: parcelOf(i.key), timeMs: auto[i.key]?.timeMs ?? null }))
      .filter((a) => a.stationId || a.parcel.trim());
    if (!assignments.length) return say('Przypisz numery do stanowiska albo wpisz działkę.');
    setBusy('Zapisuję numery zdjęć…');
    try {
      const files = Object.fromEntries(items.map((i) => [i.key, { name: i.name }]));
      const recs = buildPhotoRecords(assignments, files, stations, newId, (p) => parcelLocation(drawing, p));
      await onImported(recs);
      say(`Zapisano numery zdjęć: ${recs.length}.`);
      setItems([]);
      setManual({});
      setManualParcel({});
    } catch (e) {
      say('Błąd zapisu: ' + e.message);
    } finally {
      setBusy('');
    }
  };

  const stationLabel = (s) =>
    `${labels[s.id] || ''} ${hhmmss(new Date(s.date).getTime())}${s.parcel ? ' · ' + s.parcel : ''}${
      s.description ? ' · ' + s.description.slice(0, 25) : ''
    }`;

  return (
    <div className="panel">
      <PanelHead title="Numery zdjęć z aparatu" onClose={onClose} />
      <p className="muted small">
        Aparat połączony z tabletem przesyła zdjęcia do galerii. Aplikacja odczytuje z nich <b>tylko numery (nazwy plików) i godzinę</b>.
        Zdjęcia nie są kopiowane do aplikacji ani do paczki ZIP. Numer przypisujesz do <b>stanowiska</b> (📷 Zdjęcie, potem <i>Osobny aparat</i>:
        punkt, kierunek, działka, opis) albo od razu do <b>działki</b>.
      </p>
      <p className="info">
        Stanowiska: <b>{stations.length}</b>
      </p>

      <div className="field">
        <label>Zegar aparatu względem tabletu (aparat spieszy się o…)</label>
        <div className="row">
          <input className="num" value={offsetText} onChange={(e) => saveOffset(e.target.value)} placeholder="np. -1:05" />
          <span className="muted small">{offsetSec == null ? 'niepoprawny zapis' : offsetSec === 0 ? 'bez poprawki' : `${offsetSec} s`}</span>
          <button type="button" onClick={() => setShowClock(true)}>
            🕒 Pokaż zegar
          </button>
        </div>
        <small className="muted">
          Na początku sesji pokaż zegar i zrób aparatem zdjęcie ekranu. Na liście oznacz je przyciskiem 🕒. Możesz też wpisać różnicę: „75”, „-1:05”,
          „0:02:10”.
        </small>
      </div>
      <div className="field">
        <label>Największa różnica czasu zdjęcie–stanowisko [min]</label>
        <input
          className="num"
          inputMode="decimal"
          value={gapMin}
          onChange={(e) => {
            setGapMin(e.target.value);
            setSetting('cameraGapMin', e.target.value);
          }}
        />
      </div>

      <input ref={inp} type="file" accept="image/*" multiple hidden onChange={onFiles} />
      <button className="primary big" disabled={!!busy} onClick={() => inp.current.click()}>
        🔢 Odczytaj numery zdjęć z galerii
      </button>
      {busy && <p className="info">⏳ {busy}</p>}

      <datalist id="cam-parcels">
        {(parcelIds || []).slice(0, 5000).map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>

      {items.length > 0 && (
        <>
          <ul className="records import">
            {items.map((it) => {
              const a = auto[it.key] || {
                timeMs: it.exifMs != null ? it.exifMs - (offsetSec ?? 0) * 1000 : null,
                how: '',
                diffSec: null,
              };
              const isClock = clockKeys.has(it.key);
              const sel = stationOf(it.key) || '';
              const parcel = parcelOf(it.key);
              const ok = sel || parcel.trim();
              const diff =
                a.diffSec != null && sel
                  ? ` · ${a.diffSec > 0 ? '+' : ''}${Math.abs(a.diffSec) < 120 ? a.diffSec + ' s' : Math.round(a.diffSec / 60) + ' min'} od stanowiska`
                  : '';
              return (
                <li key={it.key} className={isClock ? 'clock' : ok ? '' : 'unassigned'}>
                  <div className="rec-body">
                    <b className="photo-no">{photoNumber(it.name)}</b>
                    <div className="muted small">
                      {isClock
                        ? 'zdjęcie zegara – pominięte'
                        : [
                            a.timeMs != null ? hhmmss(a.timeMs) : 'brak godziny',
                            it.known ? 'już jest w aplikacji' : '',
                            it.key in manual ? 'ręcznie' : a.how,
                          ]
                            .filter(Boolean)
                            .join(' · ') + diff}
                    </div>
                    {!isClock && (
                      <div className="assign">
                        <select value={sel} onChange={(e) => setManual({ ...manual, [it.key]: e.target.value })}>
                          <option value="">— bez stanowiska —</option>
                          {stations.map((s) => (
                            <option key={s.id} value={s.id}>
                              {stationLabel(s)}
                            </option>
                          ))}
                        </select>
                        <input
                          list="cam-parcels"
                          value={parcel}
                          placeholder="działka"
                          onChange={(e) => setManualParcel({ ...manualParcel, [it.key]: e.target.value })}
                        />
                      </div>
                    )}
                  </div>
                  {!isClock ? (
                    <button className="icon" title="To zdjęcie zegara" onClick={() => markClock(it)}>
                      🕒
                    </button>
                  ) : (
                    <button className="icon" title="Cofnij" onClick={() => setClockKeys(new Set([...clockKeys].filter((k) => k !== it.key)))}>
                      ↺
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <button className="primary big" disabled={!!busy || !assignedCount} onClick={save}>
            Zapisz przypisane numery ({assignedCount} z {active.length})
          </button>
        </>
      )}
      {showClock && <ClockOverlay onClose={() => setShowClock(false)} />}
    </div>
  );
}

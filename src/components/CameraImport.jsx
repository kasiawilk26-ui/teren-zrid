import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelHead } from './common.jsx';
import {
  readExifTime,
  matchPhotos,
  buildPhotoRecords,
  parseOffset,
  formatOffset,
  offsetFromClockPhoto,
} from '../lib/cameraImport.js';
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

export function CameraImportPanel({ photos, labels, onImported, say, onClose }) {
  const [offsetText, setOffsetText] = useState('0');
  const [gapMin, setGapMin] = useState('10');
  const [items, setItems] = useState([]); // {key, name, file, exifMs, url}
  const [manual, setManual] = useState({}); // key → stationId | '' (pomiń)
  const [clockKeys, setClockKeys] = useState(new Set());
  const [busy, setBusy] = useState('');
  const [showClock, setShowClock] = useState(false);
  const inp = useRef(null);

  useEffect(() => {
    getSetting('cameraOffset', '0').then(setOffsetText);
    getSetting('cameraGapMin', '10').then(setGapMin);
  }, []);
  useEffect(() => () => items.forEach((i) => URL.revokeObjectURL(i.url)), [items]);

  const offsetSec = parseOffset(offsetText);
  const stations = useMemo(() => photos.filter((p) => !p.hasImage).sort((a, b) => String(a.date).localeCompare(String(b.date))), [photos]);

  const auto = useMemo(() => {
    const list = items.filter((i) => !clockKeys.has(i.key));
    const res = matchPhotos(list, stations, { offsetSec: offsetSec ?? 0, maxGapSec: (parseFloat(gapMin) || 10) * 60 });
    return Object.fromEntries(res.map((r) => [r.key, r]));
  }, [items, stations, offsetSec, gapMin, clockKeys]);

  const finalStation = (key) => (key in manual ? manual[key] || null : auto[key]?.stationId || null);
  const assignedCount = items.filter((i) => !clockKeys.has(i.key) && finalStation(i.key)).length;

  const onFiles = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy(`Czytam godziny z ${files.length} zdjęć…`);
    const next = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      next.push({ key: `${f.name}|${f.size}|${f.lastModified}`, name: f.name, file: f, exifMs: await readExifTime(f), url: URL.createObjectURL(f) });
      if (i % 10 === 9) setBusy(`Czytam godziny: ${i + 1} / ${files.length}`);
    }
    next.sort((a, b) => (a.exifMs ?? Infinity) - (b.exifMs ?? Infinity) || a.name.localeCompare(b.name));
    setItems(next);
    setManual({});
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
    const assignments = items
      .filter((i) => !clockKeys.has(i.key))
      .map((i) => ({ key: i.key, stationId: finalStation(i.key), timeMs: auto[i.key]?.timeMs ?? null }))
      .filter((a) => a.stationId);
    if (!assignments.length) return say('Żadne zdjęcie nie jest przypisane do stanowiska.');
    setBusy('Zapisuję zdjęcia na tablecie…');
    try {
      const files = Object.fromEntries(items.map((i) => [i.key, i.file]));
      const recs = buildPhotoRecords(assignments, files, stations, newId);
      await onImported(recs);
      say(`Zapisano ${recs.length} zdjęć z aparatu.`);
      setItems([]);
      setManual({});
    } catch (e) {
      say('Błąd zapisu: ' + e.message);
    } finally {
      setBusy('');
    }
  };

  const stationLabel = (s) =>
    `${labels[s.id] || ''} ${hhmmss(new Date(s.date).getTime())}${s.parcel ? ' · ' + s.parcel : ''}${s.externalName ? ' · ' + s.externalName : ''}`;

  return (
    <div className="panel">
      <PanelHead title="Zdjęcia z aparatu" onClose={onClose} />
      <p className="muted small">
        1) W terenie przy każdym ujęciu zapisz <b>stanowisko</b>: 📷 Zdjęcie, potem <i>Osobny aparat</i> (punkt, kierunek, działka, opis, godzina).
        2) Aplikacją aparatu prześlij zdjęcia do galerii tabletu. 3) Tutaj wybierz je z galerii. Program dopasuje każde do najbliższego w czasie stanowiska.
      </p>
      <p className="info">
        Stanowiska bez zdjęcia: <b>{stations.length}</b>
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
          Na początku sesji pokaż zegar i zrób aparatem zdjęcie ekranu. Na liście poniżej oznacz je przyciskiem „🕒 to zegar”. Możesz też wpisać różnicę: „75”, „-1:05”, „0:02:10”.
        </small>
      </div>
      <div className="field">
        <label>Największa różnica czasu zdjęcie–stanowisko [min]</label>
        <input className="num" inputMode="decimal" value={gapMin} onChange={(e) => (setGapMin(e.target.value), setSetting('cameraGapMin', e.target.value))} />
      </div>

      <input ref={inp} type="file" accept="image/*" multiple hidden onChange={onFiles} />
      <button className="primary big" disabled={!!busy} onClick={() => inp.current.click()}>
        🖼 Wybierz zdjęcia z galerii
      </button>
      {busy && <p className="info">⏳ {busy}</p>}

      {items.length > 0 && (
        <>
          <ul className="records import">
            {items.map((it) => {
              const a = auto[it.key];
              const isClock = clockKeys.has(it.key);
              const sel = it.key in manual ? manual[it.key] : a?.stationId || '';
              return (
                <li key={it.key} className={isClock ? 'clock' : sel ? '' : 'unassigned'}>
                  <img className="thumb" src={it.url} alt="" loading="lazy" />
                  <div className="rec-body">
                    <b>{it.name}</b>
                    <div className="muted small">
                      {isClock
                        ? 'zdjęcie zegara – pominięte'
                        : `${a?.timeMs != null ? hhmmss(a.timeMs) : 'brak godziny'} · ${it.key in manual ? 'ręcznie' : a?.how}${
                            a?.diffSec != null && sel
                              ? ` · ${a.diffSec > 0 ? '+' : ''}${Math.abs(a.diffSec) < 120 ? a.diffSec + ' s' : Math.round(a.diffSec / 60) + ' min'} od stanowiska`
                              : ''
                          }`}
                    </div>
                    {!isClock && (
                      <select value={sel} onChange={(e) => setManual({ ...manual, [it.key]: e.target.value })}>
                        <option value="">— pomiń —</option>
                        {stations.map((s) => (
                          <option key={s.id} value={s.id}>
                            {stationLabel(s)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  {!isClock ? (
                    <button className="icon" title="To zdjęcie zegara" onClick={() => markClock(it)}>
                      🕒
                    </button>
                  ) : (
                    <button
                      className="icon"
                      title="Cofnij"
                      onClick={() => setClockKeys(new Set([...clockKeys].filter((k) => k !== it.key)))}
                    >
                      ↺
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <button className="primary big" disabled={!!busy || !assignedCount} onClick={save}>
            Zapisz przypisane ({assignedCount} z {items.length - clockKeys.size})
          </button>
        </>
      )}
      {showClock && <ClockOverlay onClose={() => setShowClock(false)} />}
    </div>
  );
}

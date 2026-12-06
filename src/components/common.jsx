import { getSetting, setSetting, listHistory } from '../lib/store.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { nearestParcels } from '../lib/geo.js';
import { parcelAt, nearestCorner, parcelInDirection } from '../lib/parcels.js';

export function PanelHead({ title, onClose }) {
  return (
    <div className="panel-head">
      <h2>{title}</h2>
      {onClose && (
        <button className="icon" onClick={onClose} aria-label="Zamknij">
          ✕
        </button>
      )}
    </div>
  );
}

export const KIND_LABEL = { teryt: 'TERYT', nr_pas: 'nr (pas)', nr_czasowe: 'nr (czasowe)', nr_przed: 'nr przed', jr: 'JR' };

/** 'YYYY-MM-DDTHH:mm' w czasie lokalnym (dla input datetime-local). */
export function toLocalInput(iso) {
  const d = iso ? new Date(iso) : new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function fromLocalInput(s) {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

/** Położenie: z GPS albo wskazane na mapie. pos = {e, n, src, acc} */
export function LocationField({ pos, setPos, gps, gpsOn, startGps, requestPick, setDraftMark, optional, drawing, onPicked, pickMsg, snap = false }) {
  const parcels = drawing?.parcels;
  // Narożnik działki blisko punktu z GPS (zdjęcia robione zwykle z narożników).
  const corner = useMemo(
    () => (pos && Number.isFinite(pos.e) && pos.src === 'gps' ? nearestCorner(parcels, pos.e, pos.n, 10) : null),
    [pos, parcels],
  );
  const pick = () =>
    requestPick((c, res) => {
      // przyciąganie do narożnika w zasięgu ~palca (25 px na mapie)
      const k = snap ? nearestCorner(parcels, c[0], c[1], Math.max(0.5, 25 * (res || 0.2))) : null;
      const pt = k ? { e: k.x, n: k.y, src: 'naroznik', raw: c } : { e: c[0], n: c[1], src: 'mapa' };
      setPos(pt);
      // np. formularz zdjęcia: od razu drugie wskazanie – fotografowana działka i kierunek
      onPicked?.(pt);
    }, pickMsg);
  useEffect(() => {
    setDraftMark(pos ? [pos.e, pos.n] : null);
  }, [pos, setDraftMark]);

  const fromGps = () => {
    if (!gpsOn) startGps();
    if (gps) setPos({ e: gps.e, n: gps.n, src: 'gps', acc: gps.accuracy });
    else setPos({ waiting: true });
  };
  // Po włączeniu GPS – uzupełnij, gdy przyjdzie pierwsza pozycja.
  useEffect(() => {
    if (pos?.waiting && gps) setPos({ e: gps.e, n: gps.n, src: 'gps', acc: gps.accuracy });
  }, [gps, pos, setPos]);

  const has = pos && Number.isFinite(pos.e);
  return (
    <div className="field">
      <label>Położenie{optional ? ' (opcjonalnie)' : ''}</label>
      <div className="row">
        <button type="button" onClick={fromGps}>
          ◎ Z GPS
        </button>
        <button type="button" onClick={pick}>
          ✛ Wskaż na mapie
        </button>
        {corner && (
          <button type="button" onClick={() => setPos({ e: corner.x, n: corner.y, src: 'naroznik' })}>
            ⌖ Na narożnik ({corner.dist.toFixed(1).replace('.', ',')} m)
          </button>
        )}
        {pos?.src === 'naroznik' && pos.raw && (
          <button type="button" className="ghost" onClick={() => setPos({ e: pos.raw[0], n: pos.raw[1], src: 'mapa' })}>
            bez przyciągania
          </button>
        )}
        {has && (
          <button type="button" className="ghost" onClick={() => setPos(null)}>
            Wyczyść
          </button>
        )}
      </div>
      <div className="coords">
        {pos?.waiting && 'Czekam na GPS…'}
        {has && (
          <>
            X {pos.n.toFixed(2)} · Y {pos.e.toFixed(2)}
            <small>
              {' '}
              (
              {pos.src === 'gps'
                ? `GPS ±${Math.round(pos.acc ?? 0)} m`
                : pos.src === 'dzialka'
                  ? 'przy numerze działki'
                  : pos.src === 'naroznik'
                    ? 'narożnik działki'
                    : 'z mapy'}
              )
            </small>
          </>
        )}
        {!pos && <span className="muted">nie ustalono</span>}
      </div>
    </div>
  );
}

/** Działka: pole z podpowiedziami (najbliższe numery) i listą wszystkich numerów. */
export function ParcelField({ value, setValue, drawing, pos, parcelIds, autoRef, tappedParcel, heading }) {
  const hasPos = pos && Number.isFinite(pos.e);
  const h = heading === '' || heading == null ? NaN : parseFloat(String(heading).replace(',', '.'));
  // Działka w kierunku zdjęcia (stojąc na narożniku kilku działek) – ma pierwszeństwo.
  const ahead = useMemo(
    () => (hasPos && Number.isFinite(h) ? parcelInDirection(drawing?.parcels, pos.e, pos.n, h) : null),
    [drawing, pos, hasPos, h],
  );
  // Działka (poligon), w której leży punkt – pewniejsza niż najbliższy napis.
  const inside = useMemo(
    () => (hasPos && pos.src !== 'naroznik' ? parcelAt(drawing?.parcels, pos.e, pos.n) : null),
    [drawing, pos, hasPos],
  );
  const near = useMemo(() => {
    let list = hasPos ? nearestParcels(drawing, pos.e, pos.n, { limit: 6 }) : [];
    const top = [];
    if (ahead?.id) top.push({ text: ahead.id, kind: 'ahead', dist: 0 });
    if (inside?.id && inside.id !== ahead?.id) top.push({ text: inside.id, kind: 'inside', dist: 0 });
    const ids = new Set(top.map((t) => t.text));
    list = list.filter((p) => !ids.has(p.text));
    return [...top, ...list].slice(0, 6);
  }, [drawing, pos, hasPos, inside, ahead]);
  const last = useRef(null);
  // Automatyczna podpowiedź: działka pod punktem, a gdy jej brak – najbliższy TERYT
  // (jeśli pole jest puste lub wypełnione automatycznie).
  useEffect(() => {
    if (!near.length) return;
    const key = near[0].text;
    if (last.current === key) return;
    last.current = key;
    if (!value || autoRef.current) {
      const teryt = near.find((p) => p.kind === 'teryt' && p.dist <= near[0].dist + 15);
      setValue((near[0].kind === 'inside' || near[0].kind === 'ahead' ? near[0] : teryt || near[0]).text);
      autoRef.current = true;
    }
  }, [near, value, setValue, autoRef]);
  // Dotknięcie działki na mapie przy otwartym formularzu.
  useEffect(() => {
    if (!tappedParcel?.p?.id) return;
    autoRef.current = false;
    setValue(tappedParcel.p.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tappedParcel]);

  return (
    <div className="field">
      <label>Działka <small className="muted">(możesz też dotknąć działki na mapie)</small></label>
      <input
        list="parcel-ids"
        value={value}
        onChange={(e) => {
          autoRef.current = false;
          setValue(e.target.value);
        }}
        placeholder="numer działki / TERYT"
        autoComplete="off"
      />
      <datalist id="parcel-ids">
        {parcelIds.slice(0, 5000).map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>
      {near.length > 0 && (
        <div className="chips">
          {near.map((p) => (
            <button
              type="button"
              key={p.kind + p.text}
              className={`chip ${p.text === value ? 'on' : ''}`}
              onClick={() => {
                autoRef.current = false;
                setValue(p.text);
              }}
            >
              {p.text} <small>{p.kind === 'ahead' ? 'w kierunku zdjęcia' : p.kind === 'inside' ? 'działka pod punktem' : `${KIND_LABEL[p.kind]} · ${Math.round(p.dist)} m`}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Przyciąganie wskazanego miejsca do narożnika działki – domyślnie wyłączone, zapamiętywane. */
export function useSnapCorner() {
  const [snap, setSnap] = useState(false);
  useEffect(() => {
    getSetting('snapCorner', false).then(setSnap);
  }, []);
  const set = (v) => {
    setSnap(v);
    setSetting('snapCorner', v);
  };
  return [snap, set];
}

/** Poprzednie wersje wpisu (każda poprawka zapisuje poprzednią) – cofnięcie przypadkowej zmiany. */
export function VersionHistory({ id, onRestore }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    listHistory(id).then(setList);
  }, [id]);
  if (!list.length || !onRestore) return null;
  const fmt = (iso) => new Date(iso).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  return (
    <details className="more">
      <summary>↶ Poprzednie wersje ({list.length})</summary>
      <ul className="records">
        {list.map((h) => {
          const r = h.rec;
          return (
            <li key={h.hid}>
              <div className="rec-body">
                <div className="muted small">zmieniono {fmt(h.at)}; było:</div>
                <b>{r.externalName || r.kind || ''}</b> <span>{[r.parcel, ...(r.parcels2 || [])].filter(Boolean).join(' + ') || 'bez działki'}</span>
                {Number.isFinite(r.heading) ? <span className="muted"> · {Math.round(r.heading)}°</span> : null}
                {r.description && <div className="desc">{r.description}</div>}
              </div>
              <button
                type="button"
                onClick={() => confirm('Przywrócić tę wersję wpisu? Obecna wersja też zostanie zapamiętana.') && onRestore(r)}
              >
                ↶ Przywróć
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

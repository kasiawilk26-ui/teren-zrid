import { useEffect, useMemo, useRef } from 'react';
import { nearestParcels } from '../lib/geo.js';
import { parcelAt } from '../lib/parcels.js';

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
export function LocationField({ pos, setPos, gps, gpsOn, startGps, requestPick, setDraftMark, optional }) {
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
        <button type="button" onClick={() => requestPick((c) => setPos({ e: c[0], n: c[1], src: 'mapa' }))}>
          ✛ Wskaż na mapie
        </button>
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
              ({pos.src === 'gps' ? `GPS ±${Math.round(pos.acc ?? 0)} m` : pos.src === 'dzialka' ? 'przy numerze działki' : 'z mapy'})
            </small>
          </>
        )}
        {!pos && <span className="muted">nie ustalono</span>}
      </div>
    </div>
  );
}

/** Działka: pole z podpowiedziami (najbliższe numery) i listą wszystkich numerów. */
export function ParcelField({ value, setValue, drawing, pos, parcelIds, autoRef, tappedParcel }) {
  const hasPos = pos && Number.isFinite(pos.e);
  // Działka (poligon), w której leży punkt – pewniejsza niż najbliższy napis.
  const inside = useMemo(() => (hasPos ? parcelAt(drawing?.parcels, pos.e, pos.n) : null), [drawing, pos, hasPos]);
  const near = useMemo(() => {
    const list = hasPos ? nearestParcels(drawing, pos.e, pos.n, { limit: 6 }) : [];
    if (!inside) return list;
    return [{ text: inside.id, kind: 'inside', dist: 0 }, ...list.filter((p) => p.text !== inside.id)].slice(0, 6);
  }, [drawing, pos, hasPos, inside]);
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
      setValue((near[0].kind === 'inside' ? near[0] : teryt || near[0]).text);
      autoRef.current = true;
    }
  }, [near, value, setValue, autoRef]);
  // Dotknięcie działki na mapie przy otwartym formularzu.
  useEffect(() => {
    if (!tappedParcel?.p) return;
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
              {p.text} <small>{p.kind === 'inside' ? 'działka pod punktem' : `${KIND_LABEL[p.kind]} · ${Math.round(p.dist)} m`}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

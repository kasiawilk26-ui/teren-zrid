import { useMemo, useState } from 'react';
import { nearestParcels } from '../lib/geo.js';
import { parcelAt, nextAreaName } from '../lib/parcels.js';

/**
 * Nadanie numeru obszarowi bez numeru (np. druga część czasowego zajęcia w działce, w której rysunek
 * ma numer tylko w jednym obszarze). Najprościej: wskazać na mapie działkę z numerem – obszar dostaje
 * jej numer z dopiskiem „(2)”, a gdy ten jest zajęty – „(3)” itd. Podpowiedzi: numery napisów w pobliżu.
 */
// draft – numer wskazany na mapie (karta znika na czas wskazywania, więc wynik trzyma App)
export function AreaNamer({ parcel, drawing, parcelIds, requestPick, say = () => {}, draft, onDraft = () => {}, onSave, onCancel }) {
  const [id, setId] = useState(draft?.id ?? (parcel.custom ? parcel.id : ''));
  const [occ, setOcc] = useState(draft?.occ ?? (parcel.custom ? parcel.occ || 'czasowe' : 'czasowe'));
  const parcels = drawing?.parcels;
  const hints = useMemo(() => {
    const [x0, y0, x1, y1] = parcel.bbox;
    const near = nearestParcels(drawing, (x0 + x1) / 2, (y0 + y1) / 2, { limit: 4, maxDist: 80 });
    return [...new Set(near.map((n) => nextAreaName(n.text, parcels)).filter(Boolean))];
  }, [parcel, drawing, parcels]);
  const pickParcel = () =>
    requestPick((c) => {
      const p = parcelAt(parcels, c[0], c[1]);
      if (!p?.id) return say('Tu nie ma działki z numerem – dotknij działki (jej numeru), której częścią jest ten obszar.');
      if (p.key === parcel.key) return say('To jest ten sam obszar – dotknij działki z numerem obok.');
      const name = nextAreaName(p.id, parcels);
      const o = p.occ || occ;
      setId(name);
      setOcc(o);
      onDraft(name, o);
    }, 'Dotknij działki z numerem, której kolejną częścią jest ten obszar');
  return (
    <div className="area-namer">
      {requestPick && (
        <button type="button" className="primary" onClick={pickParcel}>
          👆 Wskaż działkę na mapie – nada numer (2), (3)…
        </button>
      )}
      <div className="row nowrap">
        <input list="parcel-ids" value={id} onChange={(e) => setId(e.target.value)} placeholder="numer obszaru, np. 2122 (2)" />
        <select value={occ} onChange={(e) => setOcc(e.target.value)} style={{ width: 'auto' }}>
          <option value="czasowe">czasowe zajęcie</option>
          <option value="pas">pas drogowy</option>
          <option value="">inne</option>
        </select>
      </div>
      {!!hints.length && (
        <div className="chips">
          {hints.map((h) => (
            <button type="button" key={h} className={`chip ${h === id ? 'on' : ''}`} onClick={() => setId(h)}>
              {h}
            </button>
          ))}
        </div>
      )}
      <datalist id="parcel-ids">
        {(parcelIds || []).slice(0, 5000).map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <div className="row">
        <button className="primary" disabled={!id.trim()} onClick={() => onSave(id.trim(), occ || null)}>
          Zapisz numer
        </button>
        {parcel.custom && (
          <button className="danger" onClick={() => onSave(null)}>
            Usuń numer
          </button>
        )}
        <button className="ghost" onClick={onCancel}>
          Anuluj
        </button>
      </div>
    </div>
  );
}

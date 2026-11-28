import { useMemo, useState } from 'react';
import { nearestParcels } from '../lib/geo.js';

/**
 * Nadanie numeru obszarowi bez numeru (np. druga część czasowego zajęcia w działce, w której rysunek
 * ma numer tylko w jednym obszarze). Podpowiedzi: numery napisów w pobliżu z dopiskiem „(2)”.
 */
export function AreaNamer({ parcel, drawing, parcelIds, onSave, onCancel }) {
  const [id, setId] = useState(parcel.custom ? parcel.id : '');
  const [occ, setOcc] = useState(parcel.custom ? parcel.occ || 'czasowe' : 'czasowe');
  const hints = useMemo(() => {
    const [x0, y0, x1, y1] = parcel.bbox;
    const near = nearestParcels(drawing, (x0 + x1) / 2, (y0 + y1) / 2, { limit: 4, maxDist: 80 });
    return near.map((n) => `${n.text} (2)`);
  }, [parcel, drawing]);
  return (
    <div className="area-namer">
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

import { useRef, useState } from 'react';
import { PanelHead, LocationField, ParcelField, toLocalInput, fromLocalInput, VersionHistory } from './common.jsx';
import { parcelLocation } from '../lib/geo.js';
import { newId } from '../lib/store.js';
import { QuickPhrases, appendPhrase } from './QuickPhrases.jsx';
import { DescGenerator } from './DescGenerator.jsx';

export const NOTE_KINDS = ['ogrodzenie', 'drzewa', 'budynek', 'uprawy', 'inne'];

export function NoteForm({ rec, onSave, onDelete, onRestoreVersion, onCancel, drawing, crs, gps, gpsOn, startGps, parcelIds, requestPick, setDraftMark, say, tappedParcel, preset }) {
  const isNew = !rec;
  const [pos, setPos] = useState(() =>
    rec && Number.isFinite(rec.e) && rec.posSource !== 'dzialka' ? { e: rec.e, n: rec.n, src: rec.posSource, acc: rec.accuracy } : null,
  );
  const [parcel, setParcel] = useState(rec?.parcel || preset?.parcel || '');
  const [kind, setKind] = useState(rec?.kind || 'ogrodzenie');
  const [customKind, setCustomKind] = useState(rec && !NOTE_KINDS.includes(rec.kind) ? rec.kind : '');
  const [description, setDescription] = useState(rec?.description || '');
  const [showGen, setShowGen] = useState(false); // okno „Opis z szablonu”
  const [date, setDate] = useState(toLocalInput(rec?.date));
  const autoParcel = useRef(isNew && !preset?.parcel);

  const realKind = NOTE_KINDS.includes(kind) && !(kind === 'inne' && customKind.trim()) ? kind : customKind.trim() || 'inne';

  const save = async () => {
    let p = pos && Number.isFinite(pos.e) ? pos : null;
    if (!p && parcel.trim()) {
      const loc = parcelLocation(drawing, parcel.trim());
      if (loc) p = { e: loc[0], n: loc[1], src: 'dzialka' };
    }
    if (!p && !parcel.trim()) return say('Przypnij notatkę do działki albo do punktu na mapie.');
    if (!description.trim() && realKind === 'inne') return say('Dodaj opis.');
    await onSave({
      id: rec?.id || newId(),
      date: fromLocalInput(date),
      parcel: parcel.trim(),
      e: p ? p.e : null,
      n: p ? p.n : null,
      posSource: p ? p.src : '',
      accuracy: p?.src === 'gps' ? p.acc : null,
      kind: realKind,
      description: description.trim(),
      crs,
      updated: new Date().toISOString(),
    });
  };

  return (
    <div className="panel form">
      <PanelHead title={isNew ? 'Nowa notatka / oględziny' : 'Notatka'} onClose={onCancel} />
      <div className="field">
        <label>Rodzaj</label>
        <div className="chips">
          {NOTE_KINDS.map((k) => (
            <button type="button" key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>
              {k}
            </button>
          ))}
        </div>
        {kind === 'inne' && (
          <input value={customKind} onChange={(e) => setCustomKind(e.target.value)} placeholder="własny rodzaj (opcjonalnie), np. studnia" />
        )}
      </div>

      <LocationField
        pos={pos}
        setPos={setPos}
        gps={gps}
        gpsOn={gpsOn}
        startGps={startGps}
        requestPick={requestPick}
        setDraftMark={setDraftMark}
        optional
        drawing={drawing}
      />

      <ParcelField value={parcel} setValue={setParcel} drawing={drawing} pos={pos} parcelIds={parcelIds} autoRef={autoParcel} tappedParcel={tappedParcel} />
      <small className="muted">Bez punktu notatka trafi w miejsce numeru działki na rysunku.</small>

      <div className="field">
        <label>Opis</label>
        <textarea rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="np. ogrodzenie z siatki na podmurówce, ok. 25 m" />
        <QuickPhrases current={description} onPick={(p) => setDescription((d) => appendPhrase(d, p))} />
        {/* opis działki z szablonu – w notatce przypiętej do działki (np. z karty działki) */}
        {parcel.trim() && (
          <button type="button" className="gen-btn" onClick={() => setShowGen(true)}>
            📋 Opis działki z szablonu
          </button>
        )}
        {showGen && (
          <DescGenerator
            onClose={() => setShowGen(false)}
            onInsert={(txt, mode) => {
              setDescription((d) => (mode === "append" && d.trim() ? d.trim() + "\n" + txt : txt));
              setShowGen(false);
            }}
          />
        )}
      </div>
      <div className="field">
        <label>Data</label>
        <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>

      <div className="actions">
        <button className="primary big green" onClick={save}>
          Zapisz
        </button>
        <button onClick={onCancel}>Anuluj</button>
        {!isNew && (
          <button
            className="danger"
            onClick={() => {
              if (confirm('Usunąć tę notatkę? Trafi do kosza (Zebrane → Kosz), skąd można ją przywrócić przez 30 dni.')) onDelete(rec.id);
            }}
          >
            Usuń
          </button>
        )}
      </div>
      {!isNew && <VersionHistory id={rec.id} onRestore={onRestoreVersion} />}
    </div>
  );
}

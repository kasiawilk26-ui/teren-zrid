import { useEffect, useRef, useState } from 'react';
import { PanelHead, LocationField, ParcelField, toLocalInput, fromLocalInput } from './common.jsx';
import { watchCompass } from '../lib/sensors.js';
import { getPhotoBlob, newId } from '../lib/store.js';

export function PhotoForm({ rec, onSave, onDelete, onCancel, drawing, crs, gps, gpsOn, startGps, parcelIds, requestPick, setDraftMark, say }) {
  const isNew = !rec;
  const [source, setSource] = useState(rec && !rec.hasImage ? 'aparat' : 'tablet');
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState('');
  const [externalName, setExternalName] = useState(rec?.externalName || '');
  const [pos, setPos] = useState(() =>
    rec && Number.isFinite(rec.e) ? { e: rec.e, n: rec.n, src: rec.posSource, acc: rec.accuracy } : null,
  );
  const [heading, setHeading] = useState(rec && Number.isFinite(rec.heading) ? String(Math.round(rec.heading)) : '');
  const [parcel, setParcel] = useState(rec?.parcel || '');
  const [description, setDescription] = useState(rec?.description || '');
  const [date, setDate] = useState(toLocalInput(rec?.date));
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const liveRef = useRef(null);
  const autoParcel = useRef(isNew);
  const fileRef = useRef(null);

  // Nowe zdjęcie: od razu pozycja z GPS (jeśli włączony / włącz go).
  useEffect(() => {
    if (!isNew) return;
    if (gps) setPos({ e: gps.e, n: gps.n, src: 'gps', acc: gps.accuracy });
    else {
      startGps();
      setPos({ waiting: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Kompas – odczyt na żywo, odświeżany kilka razy na sekundę.
  useEffect(() => {
    let lastShown = 0;
    const c = watchCompass((h) => {
      liveRef.current = h;
      const now = performance.now();
      if (now - lastShown > 250) {
        lastShown = now;
        setLive(h);
      }
    });
    return () => c.stop();
  }, []);

  // Podgląd zdjęcia (nowego lub zapisanego).
  useEffect(() => {
    let url = '';
    let cancelled = false;
    (async () => {
      const b = blob || (rec?.hasImage ? await getPhotoBlob(rec.id) : null);
      if (b && !cancelled) {
        url = URL.createObjectURL(b);
        setPreview(url);
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [blob, rec]);

  const onFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBlob(f);
    if (heading === '' && liveRef.current !== null) setHeading(String(Math.round(liveRef.current)));
    if (gps && (!pos || pos.waiting || pos.src === 'gps')) setPos({ e: gps.e, n: gps.n, src: 'gps', acc: gps.accuracy });
  };

  const save = async () => {
    if (!pos || !Number.isFinite(pos.e)) return say('Ustal położenie: z GPS albo wskaż na mapie.');
    if (source === 'tablet' && !blob && !rec?.hasImage) return say('Zrób zdjęcie albo wybierz „Osobny aparat” i wpisz numer zdjęcia.');
    const h = heading.trim() === '' ? null : ((parseFloat(heading.replace(',', '.')) % 360) + 360) % 360;
    if (heading.trim() !== '' && !Number.isFinite(h)) return say('Kierunek: wpisz liczbę stopni 0–359.');
    setBusy(true);
    try {
      const out = {
        ...(rec || {}), // zachowuje m.in. originalName / stationId zdjęć z aparatu
        id: rec?.id || newId(),
        date: fromLocalInput(date),
        parcel: parcel.trim(),
        e: pos.e,
        n: pos.n,
        posSource: pos.src,
        accuracy: pos.src === 'gps' ? pos.acc : null,
        heading: h,
        description: description.trim(),
        crs,
        hasImage: source === 'tablet',
        externalName: source === 'aparat' ? externalName.trim() : '',
        fileName: source === 'tablet' ? blob?.name || rec?.fileName || '' : '',
        mime: source === 'tablet' ? blob?.type || rec?.mime || 'image/jpeg' : '',
        updated: new Date().toISOString(),
      };
      await onSave(out, source === 'tablet' ? blob : null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel form">
      <PanelHead title={isNew ? 'Nowe zdjęcie' : 'Zdjęcie'} onClose={onCancel} />
      <div className="seg">
        <button type="button" className={source === 'tablet' ? 'on' : ''} onClick={() => setSource('tablet')}>
          Aparat tabletu
        </button>
        <button type="button" className={source === 'aparat' ? 'on' : ''} onClick={() => setSource('aparat')}>
          Osobny aparat
        </button>
      </div>

      {source === 'tablet' ? (
        <div className="field">
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
          <div className="row">
            <button type="button" className="primary big" onClick={() => fileRef.current.click()}>
              📷 {preview ? 'Zrób ponownie' : 'Zrób zdjęcie'}
            </button>
          </div>
          {preview && <img className="preview" src={preview} alt="podgląd zdjęcia" />}
        </div>
      ) : (
        <div className="field">
          <label>Numer / nazwa zdjęcia z aparatu (opcjonalnie)</label>
          <input value={externalName} onChange={(e) => setExternalName(e.target.value)} placeholder="np. DSC_0042 albo 42" />
          <small className="muted">
            To jest <b>stanowisko</b>. Zapisuje punkt, kierunek, działkę, opis i godzinę. Pliki z aparatu przypiszesz później
            w „📥 Z aparatu”: po godzinie zdjęcia (EXIF) albo po tym numerze.
          </small>
        </div>
      )}

      <LocationField pos={pos} setPos={setPos} gps={gps} gpsOn={gpsOn} startGps={startGps} requestPick={requestPick} setDraftMark={setDraftMark} />

      <div className="field">
        <label>Kierunek zdjęcia [°] (0 = północ, 90 = wschód)</label>
        <div className="row">
          <input className="num" inputMode="decimal" value={heading} onChange={(e) => setHeading(e.target.value)} placeholder="np. 135" />
          <button type="button" disabled={live === null} onClick={() => setHeading(String(Math.round(liveRef.current)))}>
            🧭 Z kompasu
          </button>
          <span className="muted">{live === null ? 'kompas niedostępny' : `teraz: ${Math.round(live)}°`}</span>
        </div>
        <small className="muted">Skieruj tył tabletu (aparat) w stronę fotografowanego miejsca i naciśnij „Z kompasu”.</small>
      </div>

      <ParcelField value={parcel} setValue={setParcel} drawing={drawing} pos={pos} parcelIds={parcelIds} autoRef={autoParcel} />

      <div className="field">
        <label>Opis</label>
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="co widać na zdjęciu" />
      </div>
      <div className="field">
        <label>Data</label>
        <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>

      <div className="actions">
        <button className="primary big" disabled={busy} onClick={save}>
          Zapisz
        </button>
        <button onClick={onCancel}>Anuluj</button>
        {!isNew && (
          <button
            className="danger"
            onClick={() => {
              if (confirm('Usunąć to zdjęcie z tabletu? Tego nie można cofnąć.')) onDelete(rec.id);
            }}
          >
            Usuń
          </button>
        )}
      </div>
    </div>
  );
}

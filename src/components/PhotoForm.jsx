import { useEffect, useRef, useState } from 'react';
import { PanelHead, LocationField, ParcelField, toLocalInput, fromLocalInput } from './common.jsx';
import { watchCompass } from '../lib/sensors.js';
import { getPhotoBlob, newId, getSetting, setSetting } from '../lib/store.js';
import { expandPhotoNumbers, nextPhotoNumber } from '../lib/photoNumbers.js';
import { parcelLocation } from '../lib/geo.js';

export function PhotoForm({ rec, onSave, onSaveMany, onDelete, onCancel, drawing, crs, gps, gpsOn, startGps, parcelIds, requestPick, setDraftMark, say, tappedParcel, preset }) {
  const isNew = !rec;
  const [lastNo, setLastNo] = useState('');
  const [source, setSource] = useState(rec && !rec.hasImage ? 'aparat' : preset?.source || 'tablet');
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState('');
  const [externalName, setExternalName] = useState(rec?.externalName || '');
  const [pos, setPos] = useState(() =>
    rec && Number.isFinite(rec.e) ? { e: rec.e, n: rec.n, src: rec.posSource, acc: rec.accuracy } : preset?.pos || null,
  );
  const [heading, setHeading] = useState(rec && Number.isFinite(rec.heading) ? String(Math.round(rec.heading)) : '');
  const [parcel, setParcel] = useState(rec?.parcel || preset?.parcel || '');
  const [description, setDescription] = useState(rec?.description || preset?.description || '');
  const [date, setDate] = useState(toLocalInput(rec?.date));
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const liveRef = useRef(null);
  const autoParcel = useRef(isNew && !preset?.parcel);
  const fileRef = useRef(null);

  // Nowe zdjęcie: od razu pozycja z GPS (jeśli włączony / włącz go).
  useEffect(() => {
    if (!isNew || preset?.pos) return; // kolejne ujęcie: punkt z poprzedniego
    if (gps) setPos({ e: gps.e, n: gps.n, src: 'gps', acc: gps.accuracy });
    else {
      startGps();
      setPos({ waiting: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ostatnio wpisany numer zdjęcia z aparatu – podpowiedź następnego (+1).
  useEffect(() => {
    getSetting('lastCameraNo', '').then(setLastNo);
    // Nowe zdjęcie zaczyna od źródła wybranego ostatnio (np. stale „Osobny aparat”).
    if (isNew) getSetting('photoSource', 'tablet').then((s) => s === 'aparat' && setSource('aparat'));
  }, []);
  useEffect(() => {
    if (isNew && source === 'aparat' && !externalName && lastNo) setExternalName(nextPhotoNumber(lastNo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, lastNo]);

  const numbers = source === 'aparat' ? expandPhotoNumbers(externalName) : { list: [], error: '' };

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

  // next = true: po zapisie od razu kolejne ujęcie z tego samego miejsca (ta sama działka, punkt i opis).
  const save = async (next = false) => {
    let p = pos && Number.isFinite(pos.e) ? pos : null;
    // Numery z osobnego aparatu można przypiąć samą działką – punkt w miejscu numeru działki.
    if (!p && source === 'aparat' && parcel.trim()) {
      const loc = parcelLocation(drawing, parcel.trim());
      if (loc) p = { e: loc[0], n: loc[1], src: 'dzialka' };
    }
    if (!p)
      return say(
        source === 'aparat'
          ? 'Ustal położenie (GPS / mapa) albo wybierz działkę, która jest na rysunku.'
          : 'Ustal położenie: z GPS albo wskaż na mapie.',
      );
    if (source === 'tablet' && !blob && !rec?.hasImage) return say('Zrób zdjęcie albo wybierz „Osobny aparat” i wpisz numer zdjęcia.');
    if (numbers.error) return say(numbers.error);
    if (!isNew && numbers.list.length > 1) return say('Przy poprawianiu wpisu podaj jeden numer.');
    const h = heading.trim() === '' ? null : ((parseFloat(heading.replace(',', '.')) % 360) + 360) % 360;
    if (heading.trim() !== '' && !Number.isFinite(h)) return say('Kierunek: wpisz liczbę stopni 0–359.');
    setBusy(true);
    try {
      if (numbers.list.length) {
        const last = numbers.list[numbers.list.length - 1];
        await setSetting('lastCameraNo', last);
      }
      if (isNew && source === 'aparat' && numbers.list.length > 1) {
        // Zakres / lista: osobny wpis dla każdego numeru (kolejność zachowana przez sekundy w dacie).
        const t0 = new Date(fromLocalInput(date)).getTime();
        const recs = numbers.list.map((no, i) => ({
          id: newId(),
          date: new Date(t0 + i * 1000).toISOString(),
          parcel: parcel.trim(),
          e: p.e,
          n: p.n,
          posSource: p.src,
          accuracy: p.src === 'gps' ? p.acc : null,
          heading: h,
          description: description.trim(),
          crs,
          hasImage: false,
          externalName: no,
          fileName: '',
          mime: '',
          updated: new Date().toISOString(),
        }));
        await onSaveMany(recs, next ? { parcel: parcel.trim(), pos: p, description: description.trim(), source } : null);
        return;
      }
      const out = {
        ...(rec || {}), // zachowuje m.in. originalName / stationId zdjęć z aparatu
        id: rec?.id || newId(),
        date: fromLocalInput(date),
        parcel: parcel.trim(),
        e: p.e,
        n: p.n,
        posSource: p.src,
        accuracy: p.src === 'gps' ? p.acc : null,
        heading: h,
        description: description.trim(),
        crs,
        hasImage: source === 'tablet',
        externalName: source === 'aparat' ? numbers.list[0] || '' : '',
        fileName: source === 'tablet' ? blob?.name || rec?.fileName || '' : '',
        mime: source === 'tablet' ? blob?.type || rec?.mime || 'image/jpeg' : '',
        updated: new Date().toISOString(),
      };
      await onSave(out, source === 'tablet' ? blob : null, next ? { parcel: parcel.trim(), pos: p, description: description.trim(), source } : null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel form">
      <PanelHead title={isNew ? (preset?.pos ? 'Kolejne ujęcie' : 'Nowe zdjęcie') : 'Zdjęcie'} onClose={onCancel} />
      {isNew && preset?.pos && (
        <p className="info small">
          To samo miejsce, działka i opis co w poprzednim zdjęciu. Zmień <b>kierunek</b> (np. „Z kompasu”) i ewentualnie opis.
        </p>
      )}
      <div className="seg">
        <button type="button" className={source === 'tablet' ? 'on' : ''} onClick={() => (setSource('tablet'), setSetting('photoSource', 'tablet'))}>
          Aparat tabletu
        </button>
        <button type="button" className={source === 'aparat' ? 'on' : ''} onClick={() => (setSource('aparat'), setSetting('photoSource', 'aparat'))}>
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
          <label>{isNew ? 'Numer(y) zdjęć z aparatu' : 'Numer zdjęcia z aparatu'}</label>
          <div className="row nowrap">
            <input
              className="photo-no-input"
              value={externalName}
              onChange={(e) => setExternalName(e.target.value)}
              placeholder="np. DSC_0123 albo DSC_0123-0131"
              autoCapitalize="characters"
            />
            <button
              type="button"
              title="Następny numer"
              onClick={() => {
                const base = numbers.list[numbers.list.length - 1] || lastNo;
                const nx = nextPhotoNumber(base);
                if (nx) setExternalName(nx);
              }}
            >
              +1
            </button>
          </div>
          {numbers.error ? (
            <small className="error">{numbers.error}</small>
          ) : numbers.list.length > 1 ? (
            <small className="info">
              Numerów: {numbers.list.length} ({numbers.list[0]} … {numbers.list[numbers.list.length - 1]}). Każdy dostanie osobny wiersz z tą samą
              działką, punktem i opisem.
            </small>
          ) : (
            <small className="muted">
              {lastNo ? `Ostatnio: ${lastNo}. ` : ''}Jeden numer, zakres od–do (DSC_0123-0131 albo DSC_0123-31) albo kilka po przecinku. Numer można
              też zostawić pusty i dopasować go później w „🔢 Z aparatu”.
            </small>
          )}
        </div>
      )}

      <LocationField
        pos={pos}
        setPos={setPos}
        gps={gps}
        gpsOn={gpsOn}
        startGps={startGps}
        requestPick={requestPick}
        setDraftMark={setDraftMark}
        optional={source === 'aparat'}
      />
      {source === 'aparat' && <small className="muted">Bez punktu numery trafią w miejsce numeru działki na rysunku.</small>}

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

      <ParcelField value={parcel} setValue={setParcel} drawing={drawing} pos={pos} parcelIds={parcelIds} autoRef={autoParcel} tappedParcel={tappedParcel} />

      <div className="field">
        <label>Opis</label>
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="co widać na zdjęciu" />
      </div>
      <div className="field">
        <label>Data</label>
        <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>

      {isNew && (
        <button className="primary big next-shot" disabled={busy} onClick={() => save(true)}>
          ↻ Zapisz i kolejne ujęcie z tego miejsca
        </button>
      )}
      <div className="actions">
        <button className="primary big" disabled={busy} onClick={() => save(false)}>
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

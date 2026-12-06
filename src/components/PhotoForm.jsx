import { useEffect, useRef, useState } from 'react';
import { PanelHead, LocationField, ParcelField, toLocalInput, fromLocalInput, useSnapCorner, VersionHistory } from './common.jsx';
import { watchCompass } from '../lib/sensors.js';
import { getPhotoBlob, newId, getSetting, setSetting } from '../lib/store.js';
import { expandPhotoNumbers, nextPhotoNumber } from '../lib/photoNumbers.js';
import { parcelLocation } from '../lib/geo.js';
import { parcelAt, nearestCorner } from '../lib/parcels.js';
import { PHOTO_COLORS, DEFAULT_PHOTO_COLOR } from '../lib/palette.js';
import { cleanExtraParcels } from '../lib/recordParcels.js';

export function PhotoForm({ rec, onSave, onSaveMany, onDelete, onRestoreVersion, onCancel, drawing, crs, gps, gpsOn, startGps, parcelIds, requestPick, setDraftMark, say, tappedParcel, preset, parcelDescriptions = {}, setDirectionArrow = () => {} }) {
  const isNew = !rec;
  const [lastNo, setLastNo] = useState('');
  const [source, setSource] = useState(rec && !rec.hasImage ? 'aparat' : preset?.source || 'tablet');
  // źródło (aparat tabletu / osobny) wczytywane z ustawień – do tego czasu nie włączamy GPS
  const [sourceReady, setSourceReady] = useState(!isNew || !!preset?.source);
  const hasPointRef = useRef(false);
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState('');
  const [externalName, setExternalName] = useState(rec?.externalName || '');
  const [pos, setPos] = useState(() =>
    rec && Number.isFinite(rec.e) ? { e: rec.e, n: rec.n, src: rec.posSource, acc: rec.accuracy } : preset?.pos || null,
  );
  const [heading, setHeading] = useState(rec && Number.isFinite(rec.heading) ? String(Math.round(rec.heading)) : '');
  const [parcel, setParcel] = useState(rec?.parcel || preset?.parcel || '');
  // pozostałe działki widoczne na tym samym zdjęciu (np. dwie małe działki na jednym ujęciu)
  const [parcels2, setParcels2] = useState(rec?.parcels2 || []);
  const [description] = useState(rec?.description || ''); // opis działki jest w notatce; tu tylko zachowany stary
  const [date, setDate] = useState(toLocalInput(rec?.date));
  // kolor znacznika na mapie (i w DXF); kolejne ujęcie dziedziczy kolor
  const [color, setColor] = useState(rec?.color || preset?.color || '');
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const liveRef = useRef(null);
  const autoParcel = useRef(isNew && !preset?.parcel);
  const fileRef = useRef(null);

  // Nowe zdjęcie: od razu pozycja z GPS (jeśli włączony / włącz go).
  // Tylko przy zdjęciu aparatem tabletu – przy osobnym aparacie miejsce wskazuje się na mapie.
  useEffect(() => {
    if (!isNew || !sourceReady || preset?.pos || source !== 'tablet' || hasPointRef.current) return; // kolejne ujęcie: punkt z poprzedniego
    if (gps) setPos({ e: gps.e, n: gps.n, src: 'gps', acc: gps.accuracy });
    else {
      startGps();
      setPos({ waiting: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, sourceReady]);

  // Ostatnio wpisany numer zdjęcia z aparatu – podpowiedź następnego (+1).
  useEffect(() => {
    getSetting('lastCameraNo', '').then(setLastNo);
    // Nowe zdjęcie zaczyna od źródła wybranego ostatnio (np. stale „Osobny aparat”).
    if (isNew && !preset?.source)
      getSetting('photoSource', 'tablet').then((s) => {
        if (s === 'aparat') setSource('aparat');
        setSourceReady(true);
      });
  }, []);
  useEffect(() => {
    if (isNew && source === 'aparat' && !externalName && lastNo) setExternalName(nextPhotoNumber(lastNo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, lastNo]);

  // Kierunek z dotknięcia: azymut od miejsca zdjęcia do wskazanego punktu na działce.
  const headingFromTap = useRef(false);
  const hasPoint = !!(pos && Number.isFinite(pos.e));
  hasPointRef.current = hasPoint;
  const arrowLen = useRef(15);
  // kierunek = azymut od miejsca zdjęcia (from) do wskazanego punktu na działce
  const aimFrom = (from, c) => {
    if (!from || !Number.isFinite(from.e)) return;
    const dE = c[0] - from.e;
    const dN = c[1] - from.n;
    if (Math.hypot(dE, dN) < 0.3) return;
    const az = ((Math.atan2(dE, dN) * 180) / Math.PI + 360) % 360;
    setHeading(String(Math.round(az)));
    arrowLen.current = Math.hypot(dE, dN); // strzałka do wskazanego punktu
    headingFromTap.current = true;
  };
  const aimAt = (c) => aimFrom(hasPoint ? pos : null, c);
  // Wskazanie fotografowanej działki: ustawia działkę i kierunek. from – punkt zdjęcia
  // (podawany wprost zaraz po wskazaniu miejsca, zanim stan formularza się odświeży).
  const pickTarget = (from) =>
    requestPick((c) => {
      const p = parcelAt(drawing?.parcels, c[0], c[1]);
      if (p?.id) {
        autoParcel.current = false;
        setParcel(p.id);
      }
      aimFrom(from || (hasPoint ? pos : null), c);
    }, 'Teraz dotknij fotografowanej działki – ustawi się działka i kierunek zdjęcia');
  useEffect(() => {
    const h = heading.trim() === '' ? NaN : parseFloat(heading.replace(',', '.'));
    if (!hasPoint || !Number.isFinite(h)) {
      setDirectionArrow(null);
      return;
    }
    if (!headingFromTap.current) arrowLen.current = 15;
    const c = PHOTO_COLORS.find((x) => x.key === color) || DEFAULT_PHOTO_COLOR;
    setDirectionArrow([pos.e, pos.n], h, arrowLen.current, c.hex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, heading, color, hasPoint]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => setDirectionArrow(null), []);

  // Dotknięcie działki na mapie przy otwartym formularzu:
  //  - gdy działka zdjęcia nie jest jeszcze ustalona – ta działka staje się główną (i ustawia kierunek,
  //    jeśli nie był wpisany ręcznie ani wzięty z kompasu);
  //  - gdy jest już ustalona – dotknięta inna działka dochodzi jako kolejna działka na tym zdjęciu
  //    (główna zostaje pierwsza, kierunek się nie zmienia).
  const mainSet = useRef(false);
  mainSet.current = !!parcel.trim();
  const [tapForField, setTapForField] = useState(null);
  useEffect(() => {
    if (!tappedParcel?.coord) return;
    const id = tappedParcel.p?.id;
    // działka podpowiedziana automatycznie (np. z GPS) to tylko zgadywanie – dotknięcie ją zastępuje
    if (mainSet.current && !autoParcel.current && id) {
      if (id !== parcel.trim()) {
        setParcels2((l) => (l.includes(id) ? l : [...l, id]));
        say(`Dodano działkę ${id} do tego zdjęcia (✕ przy numerze usuwa).`);
      }
      return;
    }
    setTapForField(tappedParcel);
    if (heading === '' || headingFromTap.current) aimAt(tappedParcel.coord);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tappedParcel]);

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
    const extra = cleanExtraParcels(parcel, parcels2);
    if (extra.length && !parcel.trim()) return say('Najpierw wskaż działkę główną zdjęcia.');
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
          parcels2: extra,
          e: p.e,
          n: p.n,
          posSource: p.src,
          accuracy: p.src === 'gps' ? p.acc : null,
          heading: h,
          description: description.trim(),
          color,
          crs,
          hasImage: false,
          externalName: no,
          fileName: '',
          mime: '',
          updated: new Date().toISOString(),
        }));
        await onSaveMany(recs, next ? { pos: p, source, color } : null);
        return;
      }
      const out = {
        ...(rec || {}), // zachowuje m.in. originalName / stationId zdjęć z aparatu
        id: rec?.id || newId(),
        date: fromLocalInput(date),
        parcel: parcel.trim(),
        parcels2: extra,
        e: p.e,
        n: p.n,
        posSource: p.src,
        accuracy: p.src === 'gps' ? p.acc : null,
        heading: h,
        description: description.trim(),
        color,
        crs,
        hasImage: source === 'tablet',
        externalName: source === 'aparat' ? numbers.list[0] || '' : '',
        fileName: source === 'tablet' ? blob?.name || rec?.fileName || '' : '',
        mime: source === 'tablet' ? blob?.type || rec?.mime || 'image/jpeg' : '',
        updated: new Date().toISOString(),
      };
      await onSave(out, source === 'tablet' ? blob : null, next ? { pos: p, source, color } : null);
    } finally {
      setBusy(false);
    }
  };

  // Druga (kolejna) działka na tym samym zdjęciu – dotknięcie działki na mapie.
  const pickExtra = () =>
    requestPick((c) => {
      const p = parcelAt(drawing?.parcels, c[0], c[1]);
      if (!p?.id) return say('W tym miejscu nie ma działki z numerem.');
      if (p.id === parcel.trim()) return say(`Działka ${p.id} jest już główną działką zdjęcia.`);
      setParcels2((l) => (l.includes(p.id) ? l : [...l, p.id]));
    }, 'Dotknij drugiej działki widocznej na tym zdjęciu');
  const extraShown = cleanExtraParcels(parcel, parcels2);

  const [snap, setSnap] = useSnapCorner();
  const placeMsg = snap ? 'Dotknij miejsca, z którego robisz zdjęcie (przyciąga do narożnika)' : 'Dotknij miejsca, z którego robisz zdjęcie';
  // ---- szybka praca w terenie: miejsce (narożnik) → fotografowana działka, jedno po drugim ----
  const pickPlace = () =>
    requestPick((c, res) => {
      const k = snap ? nearestCorner(drawing?.parcels, c[0], c[1], Math.max(0.5, 25 * (res || 0.2))) : null;
      const pt = k ? { e: k.x, n: k.y, src: 'naroznik', raw: c } : { e: c[0], n: c[1], src: 'mapa' };
      setPos(pt);
      pickTarget(pt);
    }, placeMsg);
  // Nowe zdjęcie z osobnego aparatu: od razu tryb wskazywania (kolejne ujęcie – od razu działka).
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!isNew || autoStarted.current || source !== 'aparat' || !drawing) return;
    autoStarted.current = true;
    const t = setTimeout(() => (preset?.pos ? pickTarget(preset.pos) : pickPlace()), 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, drawing]);

  const posLabel = !hasPoint
    ? 'miejsce nie wskazane'
    : pos.src === 'naroznik'
      ? 'narożnik działki'
      : pos.src === 'gps'
        ? `GPS ±${Math.round(pos.acc ?? 0)} m`
        : pos.src === 'dzialka'
          ? 'przy numerze działki'
          : 'miejsce z mapy';

  return (
    <div className="panel form">
      <PanelHead title={isNew ? (preset?.pos ? 'Kolejne zdjęcie' : 'Nowe zdjęcie') : 'Zdjęcie'} onClose={onCancel} />

      {source === 'tablet' ? (
        <div className="field">
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
          <button type="button" className="primary big" onClick={() => fileRef.current.click()}>
            📷 {preview ? 'Zrób ponownie' : 'Zrób zdjęcie aparatem tabletu'}
          </button>
          {preview && <img className="preview" src={preview} alt="podgląd zdjęcia" />}
        </div>
      ) : (
        <div className="field">
          <label>Numer zdjęcia</label>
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
          {numbers.error && <small className="error">{numbers.error}</small>}
          {!numbers.error && numbers.list.length > 1 && (
            <small className="info">
              Numerów: {numbers.list.length} ({numbers.list[0]} … {numbers.list[numbers.list.length - 1]})
            </small>
          )}
        </div>
      )}

      <div className="field">
        <button type="button" className="primary big" onClick={pickPlace}>
          📍 Wskaż na mapie: miejsce → działka
        </button>
        <div className="shot-summary">
          <span>{posLabel}</span>
          <span>
            działka <b>{parcel || '—'}</b>
            {extraShown.map((x) => (
              <b key={x}> + {x}</b>
            ))}
          </span>
          <span>
            kierunek <b>{heading !== '' ? `${heading}°` : '—'}</b>
          </span>
        </div>
        {parcel.trim() && <small className="muted">Inna działka też jest na tym zdjęciu? Dotknij jej na mapie albo:</small>}
        <div className="row extra-parcels">
          <button type="button" disabled={!parcel.trim()} onClick={pickExtra}>
            ＋ Druga działka na tym zdjęciu
          </button>
          {extraShown.map((x) => (
            <span key={x} className="chip on">
              {x}{' '}
              <button type="button" className="icon small" aria-label={`Usuń działkę ${x}`} onClick={() => setParcels2((l) => l.filter((y) => y !== x))}>
                ✕
              </button>
            </span>
          ))}
        </div>
      </div>

      <button className="primary big next-shot" disabled={busy} onClick={() => save(isNew)}>
        ✓ {isNew ? 'Zapisz i następne zdjęcie' : 'Zapisz'}
      </button>
      <div className="actions">
        {isNew && (
          <button disabled={busy} onClick={() => save(false)}>
            Zapisz i zakończ
          </button>
        )}
        <button onClick={onCancel}>Anuluj</button>
        {!isNew && (
          <button
            className="danger"
            onClick={() => {
              if (confirm('Usunąć to zdjęcie? Trafi do kosza (Zebrane → Kosz), skąd można je przywrócić przez 30 dni.')) onDelete(rec.id);
            }}
          >
            Usuń
          </button>
        )}
      </div>
      <small className="muted">Opis działki wpisujesz w notatce: dotknij działki → 📝 Notatka.</small>
      {!isNew && <VersionHistory id={rec.id} onRestore={onRestoreVersion} />}

      <details className="more">
        <summary>⚙ Więcej opcji</summary>
        <div className="seg">
          <button type="button" className={source === 'aparat' ? 'on' : ''} onClick={() => (setSource('aparat'), setSetting('photoSource', 'aparat'))}>
            Osobny aparat (numer)
          </button>
          <button type="button" className={source === 'tablet' ? 'on' : ''} onClick={() => (setSource('tablet'), setSetting('photoSource', 'tablet'))}>
            Aparat tabletu
          </button>
        </div>

        <LocationField
          pos={pos}
          setPos={setPos}
          gps={gps}
          gpsOn={gpsOn}
          startGps={startGps}
          requestPick={requestPick}
          setDraftMark={setDraftMark}
          optional={source === 'aparat'}
          pickMsg={placeMsg}
          snap={snap}
          onPicked={(pt) => pickTarget(pt)}
          drawing={drawing}
        />

        <label className="check">
          <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
          Przyciągaj wskazane miejsce do narożnika działki
        </label>

        <div className="field">
          <label>Kierunek zdjęcia [°] (0 = północ, 90 = wschód)</label>
          <div className="row">
            <input
              className="num"
              inputMode="decimal"
              value={heading}
              onChange={(e) => {
                headingFromTap.current = false;
                setHeading(e.target.value);
              }}
              placeholder="np. 135"
            />
            <button type="button" disabled={!hasPoint} onClick={() => pickTarget()}>
              🎯 Wskaż działkę
            </button>
            <button
              type="button"
              disabled={live === null}
              onClick={() => {
                headingFromTap.current = false;
                setHeading(String(Math.round(liveRef.current)));
              }}
            >
              🧭 Z kompasu
            </button>
            <span className="muted small">{live === null ? 'kompas niedostępny' : `teraz: ${Math.round(live)}°`}</span>
          </div>
        </div>

        <ParcelField value={parcel} setValue={setParcel} drawing={drawing} pos={pos} parcelIds={parcelIds} autoRef={autoParcel} tappedParcel={tapForField} heading={heading} />

        <div className="field">
          <label>Kolor znacznika na mapie</label>
          <div className="swatches">
            {PHOTO_COLORS.map((c) => {
              const on = (color || DEFAULT_PHOTO_COLOR.key) === c.key;
              return (
                <button
                  type="button"
                  key={c.key}
                  className={`swatch-btn ${on ? 'on' : ''}`}
                  style={{ background: c.hex }}
                  title={c.key}
                  aria-label={c.key}
                  onClick={() => setColor(c.key === DEFAULT_PHOTO_COLOR.key ? '' : c.key)}
                >
                  {on ? '✓' : ''}
                </button>
              );
            })}
          </div>
        </div>
        <div className="field">
          <label>Data</label>
          <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </details>
    </div>
  );
}

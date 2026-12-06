import { useEffect, useMemo, useRef, useState } from 'react';
import { PanelHead, KIND_LABEL } from './common.jsx';
import { CRS_LABELS } from '../lib/crs.js';
import { KIND_STYLE, parseInWorker } from '../lib/drawing.js';
import { DEFAULT_FILL } from '../map/MapView.js';
import { searchTexts } from '../lib/geo.js';
import { buildExportZipBlob, buildMailFiles, exportFileName, fmtDate } from '../lib/exporter.js';
import { getPhotoBlob, storageEstimate, getSetting, setSetting, listTrash, KEEP_DAYS } from '../lib/store.js';
import { recordParcels } from '../lib/recordParcels.js';

// ---------------- Wczytanie rysunku ----------------

export function LoadPanel({ drawing, crs, hasRecords, onLoaded, onClose }) {
  const [sel, setSel] = useState(crs);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [parsed, setParsed] = useState(null);
  const inp = useRef(null);

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setErr('');
    setParsed(null);
    setBusy(`Wczytuję ${f.name} (${(f.size / 1048576).toFixed(1)} MB)…`);
    try {
      const d = await parseInWorker(f);
      if (!d.layers.length) throw new Error('W pliku nie ma elementów rysunku (sekcja ENTITIES jest pusta).');
      setParsed(d);
      if (d.guessedCrs && CRS_LABELS[d.guessedCrs]) setSel(d.guessedCrs);
    } catch (ex) {
      setErr('Nie udało się wczytać pliku: ' + ex.message);
    } finally {
      setBusy('');
    }
  };

  const apply = async () => {
    if (hasRecords && sel !== crs && !confirm('Zebrane zdjęcia i notatki mają współrzędne w układzie ' + crs + '. Zmienić układ na ' + sel + '?')) return;
    setBusy('Zapisuję rysunek na tablecie…');
    try {
      await onLoaded(parsed, sel);
    } finally {
      setBusy('');
    }
  };

  const count = (d) => {
    let lines = 0;
    let texts = 0;
    for (const l of d.layers) {
      lines += l.ends.length;
      texts += l.texts.length;
    }
    return { lines, texts };
  };

  return (
    <div className="panel">
      <PanelHead title="Rysunek DXF" onClose={drawing ? onClose : null} />
      {drawing && (
        <p className="info">
          Wczytany: <b>{drawing.name}</b>
          <br />
          {fmtDate(drawing.loadedAt)} · {drawing.layers.length} warstw · układ {crs}
        </p>
      )}
      {/* bez „accept” – Android często nie zna typu .dxf i wyszarza plik */}
      <input ref={inp} type="file" hidden onChange={onFile} />
      <button className="primary big" disabled={!!busy} onClick={() => inp.current.click()}>
        📂 Wybierz plik DXF z tabletu
      </button>
      {busy && <p className="info">⏳ {busy}</p>}
      {err && <p className="error">{err}</p>}
      {parsed && (
        <div className="field">
          <p className="info">
            <b>{parsed.name}</b>: {parsed.layers.length} warstw, {count(parsed).lines.toLocaleString('pl')} linii,{' '}
            {count(parsed).texts.toLocaleString('pl')} napisów.
          </p>
          <label>Układ współrzędnych rysunku (DXF go nie zapisuje)</label>
          <select value={sel} onChange={(e) => setSel(e.target.value)}>
            {Object.entries(CRS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
                {k === parsed.guessedCrs ? ' – pasuje do współrzędnych' : ''}
              </option>
            ))}
          </select>
          {parsed.guessedCrs && parsed.guessedCrs !== sel && (
            <p className="error">Uwaga: współrzędne w pliku wyglądają na {parsed.guessedCrs}.</p>
          )}
          <button className="primary big" disabled={!!busy} onClick={apply}>
            Pokaż na mapie
          </button>
        </div>
      )}
      <p className="muted small">
        Plik jest czytany tylko na tablecie i zapamiętywany w pamięci przeglądarki – po ponownym uruchomieniu nie trzeba go wczytywać.
        Wczytanie nowego pliku zastępuje poprzedni rysunek; zebrane zdjęcia i notatki zostają.
      </p>
    </div>
  );
}

// ---------------- Warstwy ----------------

/** Wybór koloru: kwadracik z kolorem (systemowy próbnik). */
function ColorPick({ value, onChange, title }) {
  return <input type="color" className="color-pick" value={value} title={title || 'Zmień kolor'} onChange={(e) => onChange(e.target.value)} />;
}

export function LayersPanel({ drawing, visibility, onToggle, base, setBase, online, showRec, setShowRec, colors = {}, setColors, onSavePreset, onRestorePreset, presetAt, onClose }) {
  const setColor = (key, val) => setColors({ ...colors, [key]: val });
  const customCount = Object.keys(colors).length;
  const groups = useMemo(() => {
    const g = {};
    for (const l of drawing?.layers || []) (g[l.kind] ||= []).push(l);
    return g;
  }, [drawing]);
  const order = ['pas', 'czasowe', 'dzialki', 'przed', 'nr_pas', 'nr_czasowe', 'nr_przed', 'jr', 'teryt', 'inne'];
  const setGroup = (ls, v) => ls.forEach((l) => onToggle(l.name, v));

  return (
    <div className="panel">
      <PanelHead title="Warstwy" onClose={onClose} />
      <div className="row">
        <button className="primary" onClick={onSavePreset}>
          💾 Zapisz ustawienia warstw
        </button>
        <button disabled={!presetAt} onClick={onRestorePreset}>
          ↺ Przywróć zapisane
        </button>
      </div>
      <small className="muted">
        {presetAt ? `Zapisane: ${fmtDate(presetAt)}. ` : ""}Zapis obejmuje włączone warstwy, kolory i podkład. Zmiany i tak zapamiętują się na bieżąco.
      </small>
      <div className="field">
        <label>Podkład {online ? '' : '(brak sieci – podkład niedostępny)'}</label>
        <div className="seg">
          {[
            ['none', 'Bez podkładu'],
            ['osm', 'OSM'],
            ['orto', 'Ortofoto'],
          ].map(([k, v]) => (
            <button key={k} className={base === k ? 'on' : ''} onClick={() => setBase(k)}>
              {v}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Zebrane w terenie</label>
        <label className="check">
          <input type="checkbox" checked={showRec.photos} onChange={(e) => setShowRec({ ...showRec, photos: e.target.checked })} />
          <span className="swatch dot" style={{ background: '#1565c0' }} /> Zdjęcia
        </label>
        <label className="check">
          <input type="checkbox" checked={showRec.notes} onChange={(e) => setShowRec({ ...showRec, notes: e.target.checked })} />
          <span className="swatch dot sq" style={{ background: '#2e7d32' }} /> Notatki
        </label>
      </div>
      {drawing?.parcels && (
        <div className="field">
          <label>Działki (obszary z rysunku)</label>
          <label className="check">
            <input type="checkbox" checked={visibility.__parcels !== false} onChange={(e) => onToggle('__parcels', e.target.checked)} />
            Wypełnienie działek ({drawing.parcels.length})
          </label>
          <div className="color-row">
            {[
              ['pas', 'pas drogowy'],
              ['czasowe', 'czasowe zajęcie'],
              ['inne', 'pozostałe'],
            ].map(([k, label]) => (
              <label key={k} className="color-item">
                <ColorPick value={colors['fill_' + k] || DEFAULT_FILL[k]} onChange={(v) => setColor('fill_' + k, v)} />
                {label}
              </label>
            ))}
          </div>
          <label className="color-item">
            Krycie wypełnienia: {colors.fillOpacity ?? 16}%
            <input
              type="range"
              min="0"
              max="70"
              step="2"
              value={colors.fillOpacity ?? 16}
              onChange={(e) => setColor('fillOpacity', Number(e.target.value))}
            />
          </label>
          {drawing.parcelStats && (
            <small className="muted">
              Zbudowane z linii {drawing.parcelStats.zrodlo.join(', ')} jak w GeoZRID. Numer pochodzi z napisu w środku działki.
              Obszary bez numeru: {drawing.parcelStats.bezNumeru}, kilka numerów w jednym obszarze: {drawing.parcelStats.wieleNumerow}.
            </small>
          )}
        </div>
      )}
      {!drawing && <p className="muted">Brak rysunku.</p>}
      {drawing && (
        <div className="row">
          <small className="muted" style={{ flex: 1 }}>
            Kolor zmienisz, dotykając kwadracika po prawej stronie warstwy.
          </small>
          <button disabled={!customCount} onClick={() => confirm('Przywrócić domyślne kolory wszystkich warstw?') && setColors({})}>
            Kolory domyślne
          </button>
        </div>
      )}
      {order
        .filter((k) => groups[k])
        .map((k) => {
          const ls = groups[k];
          const st = KIND_STYLE[k];
          const allOn = ls.every((l) => visibility[l.name] !== false);
          return (
            <div className="group" key={k}>
              <div className="group-head-row">
                <label className="check group-head">
                  <input type="checkbox" checked={allOn} onChange={(e) => setGroup(ls, e.target.checked)} />
                  <b>{st.label}</b>
                </label>
                <ColorPick value={colors[k] || st.color} onChange={(v) => setColor(k, v)} title={`Kolor: ${st.label}`} />
              </div>
              {ls.length > 1 &&
                ls.map((l) => (
                  <label className="check sub" key={l.name}>
                    <input type="checkbox" checked={visibility[l.name] !== false} onChange={(e) => onToggle(l.name, e.target.checked)} />
                    {l.norm} <small className="muted">({l.ends.length || l.texts.length})</small>
                  </label>
                ))}
              {ls.length === 1 && <div className="sub muted small">{ls[0].norm}</div>}
            </div>
          );
        })}
    </div>
  );
}

// ---------------- Wyszukiwanie ----------------

export function SearchPanel({ drawing, onPick, onClose }) {
  const [q, setQ] = useState('');
  const res = useMemo(() => (q.trim().length >= 1 ? searchTexts(drawing, q, 60) : []), [drawing, q]);
  const inp = useRef(null);
  useEffect(() => inp.current?.focus(), []);
  return (
    <div className="panel">
      <PanelHead title="Szukaj działki" onClose={onClose} />
      <input
        ref={inp}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="numer działki, JR (np. G1009) lub TERYT"
        onKeyDown={(e) => e.key === 'Enter' && res[0] && onPick([res[0].x, res[0].y])}
      />
      {!drawing && <p className="muted">Najpierw wczytaj rysunek.</p>}
      {q && !res.length && drawing && <p className="muted">Nic nie znaleziono.</p>}
      <ul className="results">
        {res.map((r, i) => (
          <li key={i}>
            <button onClick={() => onPick([r.x, r.y])}>
              <span className="res-text">{r.text}</span>
              <small className="muted">
                {KIND_LABEL[r.kind] || r.kind} · {r.layer.replace(/(_[LT]_0)+$/, '')}
              </small>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------- Lista zebranych ----------------

function Thumb({ id }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let u = '';
    getPhotoBlob(id).then((b) => {
      if (b) {
        u = URL.createObjectURL(b);
        setUrl(u);
      }
    });
    return () => u && URL.revokeObjectURL(u);
  }, [id]);
  return url ? <img className="thumb" src={url} alt="" loading="lazy" /> : <div className="thumb" />;
}

/** Kosz: usunięte zdjęcia i notatki (przez 30 dni) – przywracanie jednym dotknięciem. */
function TrashList({ onRestore }) {
  const [items, setItems] = useState(null);
  const load = () => listTrash().then(setItems);
  useEffect(() => {
    load();
  }, []);
  if (!items) return <p className="muted">Wczytuję…</p>;
  if (!items.length) return <p className="muted">Kosz jest pusty.</p>;
  return (
    <>
      <small className="muted">Usunięte wpisy są tu przez {KEEP_DAYS} dni, potem znikają same.</small>
      <ul className="records">
        {items.map((t) => (
          <li key={t.tid}>
            <div className="rec-body">
              <b>{t.type === 'photo' ? '📷 ' + (t.rec.externalName || 'zdjęcie z tabletu') : '📝 notatka'}</b>{' '}
              <span>{recordParcels(t.rec).join(' + ') || <i className="muted">bez działki</i>}</span>
              <div className="muted small">usunięto {fmtDate(t.deletedAt)}</div>
              {t.rec.description && <div className="desc">{t.rec.description}</div>}
            </div>
            <button
              onClick={async () => {
                await onRestore(t.tid);
                load();
              }}
            >
              ↶ Przywróć
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function ListPanel({ photos, notes, onShow, onEdit, onRestore, onClose }) {
  const [tab, setTab] = useState('photos');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(100);
  // Najnowsze na górze; przy tysiącach wpisów pokazujemy po 100 (szybkie otwieranie na tablecie).
  const all = useMemo(() => {
    if (tab === 'trash') return [];
    const src = (tab === 'photos' ? photos : notes).slice().reverse();
    const s = q.trim().toLowerCase();
    if (!s) return src;
    return src.filter((r) =>
      [r.label, recordParcels(r).join(' '), r.externalName, r.description, r.kind].some((v) => String(v || '').toLowerCase().includes(s)),
    );
  }, [tab, photos, notes, q]);
  const items = all.slice(0, limit);
  return (
    <div className="panel">
      <PanelHead title="Zebrane w terenie" onClose={onClose} />
      <div className="seg">
        <button className={tab === 'photos' ? 'on' : ''} onClick={() => (setTab('photos'), setLimit(100))}>
          Zdjęcia ({photos.length})
        </button>
        <button className={tab === 'notes' ? 'on' : ''} onClick={() => (setTab('notes'), setLimit(100))}>
          Notatki ({notes.length})
        </button>
        <button className={tab === 'trash' ? 'on' : ''} onClick={() => setTab('trash')}>
          🗑 Kosz
        </button>
      </div>
      {tab === 'trash' ? (
        <TrashList onRestore={onRestore} />
      ) : (
        <>
      <input type="search" value={q} onChange={(e) => (setQ(e.target.value), setLimit(100))} placeholder="szukaj: działka, numer zdjęcia, opis" />
      {!items.length && <p className="muted">Brak wpisów.</p>}
      <ul className="records">
        {items.map((r) => (
          <li key={r.id}>
            {tab === 'photos' && (r.hasImage ? <Thumb id={r.id} /> : <div className="thumb cam">📷<small>{r.externalName}</small></div>)}
            <div className="rec-body" onClick={() => onEdit(tab === 'photos' ? 'photo' : 'note', r)}>
              <b>{r.label}</b> {tab === 'notes' && <span className="tag">{r.kind}</span>} <span>{recordParcels(r).join(' + ') || <i className="muted">bez działki</i>}</span>
              <div className="muted small">
                {fmtDate(r.date)}
                {Number.isFinite(r.heading) ? ` · ${Math.round(r.heading)}°` : ''}
              </div>
              {r.description && <div className="desc">{r.description}</div>}
            </div>
            {Number.isFinite(r.e) && (
              <button className="icon" onClick={() => onShow(r)} title="Pokaż na mapie">
                ⌖
              </button>
            )}
          </li>
        ))}
      </ul>
      {all.length > items.length && (
        <button onClick={() => setLimit((l) => l + 100)}>
          Pokaż więcej ({items.length} z {all.length})
        </button>
      )}
        </>
      )}
    </div>
  );
}

// ---------------- Eksport ----------------

export function ExportPanel({ photos, notes, crs, drawing, onClear, say, onClose }) {
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null); // {file, url}
  const [est, setEst] = useState(null);
  useEffect(() => {
    storageEstimate().then(setEst);
  }, [photos.length]);
  useEffect(() => () => result?.url && URL.revokeObjectURL(result.url), [result]);

  const build = async () => {
    setBusy('Przygotowuję paczkę…');
    try {
      const { blob } = await buildExportZipBlob({
        photos,
        notes,
        crs,
        drawingName: drawing?.name || '',
        getBytes: async (p) => {
          const b = await getPhotoBlob(p.id);
          return b ? new Uint8Array(await b.arrayBuffer()) : null;
        },
        onProgress: (d, t) => setBusy(`Pakuję zdjęcia: ${d} / ${t}`),
      });
      const name = exportFileName();
      const file = new File([blob], name, { type: 'application/zip' });
      const r = { file, url: URL.createObjectURL(blob), name };
      setResult(r);
      return r;
    } catch (e) {
      say('Błąd eksportu: ' + e.message);
    } finally {
      setBusy('');
    }
  };

  // ---- wysyłka e-mailem: zapis ZIP w Pobranych + otwarcie poczty z gotową wiadomością ----
  const [mailTo, setMailTo] = useState('');
  useEffect(() => {
    getSetting('mailTo', '').then(setMailTo);
  }, []);
  const saveZipToDownloads = (r) => {
    const a = document.createElement('a');
    a.href = r.url;
    a.download = r.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const sendMail = async () => {
    // 1) Załączniki, które Chrome pozwala dołączyć: CSV (Excel) + DXF jako .txt.
    //    Budowane od razu (szybko), żeby udostępnianie zmieściło się w „dotknięciu” użytkowniczki.
    const mf = buildMailFiles({ photos, notes });
    const files = mf.map((f) => new File([f.data], f.name, { type: f.type }));
    const stamp = mf[0].name.replace(/^zdjecia_|\.csv$/g, '');
    const subject = `Teren ZRID – raport ${stamp}`;
    const body = [
      'Raport z aplikacji terenowej Teren ZRID.',
      `Zdjęcia: ${photos.length}, notatki: ${notes.length}, układ: ${crs}${drawing?.name ? `, rysunek: ${drawing.name}` : ''}.`,
      'Załączniki: zdjecia_*.csv i notatki_*.csv (Excel), teren_*_dxf.txt (zmień końcówkę na .dxf, aby otworzyć w EwMapie).',
      'Pełna paczka ZIP (Excel, DXF, zdjęcia z tabletu) jest zapisana na tablecie w Pobranych.',
    ].join('\n');
    if (navigator.canShare?.({ files })) {
      try {
        await navigator.share({ files, title: subject, text: body });
        say('Pełna paczka ZIP zapisuje się też w Pobranych.');
        const r = result || (await build());
        if (r) saveZipToDownloads(r);
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    // 2) Przeglądarka nie udostępnia plików: ZIP do Pobranych i poczta z adresem, tematem i treścią.
    const r = result || (await build());
    if (!r) return;
    const a = document.createElement('a');
    a.href = r.url;
    a.download = r.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    say(`Zapisano ${r.name} w Pobranych – w poczcie dołącz go spinaczem.`);
    // adres bez kodowania „@” (część programów pocztowych go nie dekoduje); usuwamy tylko spacje
    const to = mailTo.replace(/\s+/g, '');
    setTimeout(() => {
      window.location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(mailBody(r))}`;
    }, 900);
  };
  const mailBody = (r) =>
    [
      'Eksport z aplikacji terenowej Teren ZRID.',
      `Plik: ${r.name} (${(r.file.size / 1048576).toFixed(1)} MB)`,
      `Zdjęcia: ${photos.length}, notatki: ${notes.length}, układ: ${crs}`,
      drawing?.name ? `Rysunek: ${drawing.name}` : '',
      '',
      'Załącznik: plik ZIP z folderu Pobrane (Excel, DXF, zdjęcia).',
    ]
      .filter((l, i) => l !== '' || i > 3)
      .join('\n');

  const canShare = result && navigator.canShare?.({ files: [result.file] });
  const share = async () => {
    try {
      await navigator.share({ files: [result.file], title: result.name });
    } catch (e) {
      if (e.name !== 'AbortError') say('Nie udało się udostępnić: ' + e.message);
    }
  };

  const withImg = photos.filter((p) => p.hasImage).length;
  return (
    <div className="panel">
      <PanelHead title="Eksport do biura" onClose={onClose} />
      <p className="info">
        Zdjęcia: <b>{photos.length}</b> (z tabletu {withImg}, z osobnego aparatu {photos.length - withImg}) · Notatki: <b>{notes.length}</b>
      </p>
      <p className="muted small">
        Paczka ZIP: <b>teren.xlsx</b> (arkusze Zdjęcia, Notatki), <b>teren.dxf</b> (R12, warstwy TEREN_ZDJECIA i TEREN_NOTATKI, do EwMapy),
        folder <b>zdjecia/</b> z nazwami jak w Excelu oraz <b>dane.json</b> (kopia zapasowa). Współrzędne w układzie {crs}: X = północ, Y = wschód.
      </p>
      <div className="field">
        <label>Adres e-mail biura (zapamiętywany)</label>
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          value={mailTo}
          onChange={(e) => {
            setMailTo(e.target.value);
            setSetting('mailTo', e.target.value);
          }}
          placeholder="np. biuro@firma.pl"
        />
      </div>
      <button className="primary big" disabled={!!busy || !(photos.length + notes.length)} onClick={sendMail}>
        📧 Eksportuj i wyślij e-mailem
      </button>
      <small className="muted">
        Otworzy się okno „Udostępnij”: wybierz Gmail (lub inną pocztę). Raport jest już dołączony (CSV do Excela i DXF jako .txt),
        temat i treść też są wpisane, wystarczy wpisać adres i wysłać. Pełna paczka ZIP zapisze się w Pobranych.

      </small>
      <button disabled={!!busy || !(photos.length + notes.length)} onClick={() => build()}>
        📦 Tylko przygotuj paczkę ZIP
      </button>
      {busy && <p className="info">⏳ {busy}</p>}
      {result && (
        <div className="field">
          <p className="info">
            Gotowe: <b>{result.name}</b> ({(result.file.size / 1048576).toFixed(1)} MB)
          </p>
          <div className="row">
            <a className="btn primary" href={result.url} download={result.name}>
              ⬇ Zapisz do Pobranych
            </a>
            {canShare && <button onClick={share}>Udostępnij…</button>}
          </div>
        </div>
      )}
      {est && (
        <p className="muted small">
          Pamięć przeglądarki: zajęte {(est.usage / 1048576).toFixed(0)} MB z dostępnych ok. {(est.quota / 1073741824).toFixed(1)} GB.
        </p>
      )}
      <hr />
      <p className="muted small">Dane zostają na tablecie także po eksporcie. Gdy paczka jest już w biurze, możesz je usunąć:</p>
      <button
        className="danger"
        disabled={!(photos.length + notes.length)}
        onClick={() => {
          if (!confirm(`Usunąć z tabletu wszystkie zdjęcia (${photos.length}) i notatki (${notes.length})? Najpierw zapisze się kopia w Pobranych, a wpisy trafią do kosza na 30 dni.`)) return;
          if (!confirm('Na pewno? Upewnij się, że paczka ZIP jest zapisana w biurze.')) return;
          onClear();
        }}
      >
        Usuń zebrane dane z tabletu
      </button>
    </div>
  );
}

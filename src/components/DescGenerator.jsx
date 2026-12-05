import { useEffect, useMemo, useState } from 'react';
import { SIDES, ZAK, USES, ELS, ROADS, WATERS, emptyState, buildDescription } from '../lib/descTemplates.js';
import { getSetting, setSetting } from '../lib/store.js';

const SideSelect = ({ value, onChange }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)}>
    {SIDES.map((s) => (
      <option key={s} value={s}>
        {s || '— bez strony —'}
      </option>
    ))}
  </select>
);

/**
 * „Opis z szablonu” – generator opisu działki (sposób użytkowania, elementy, dostęp do drogi, wody, uwagi).
 * Ostatnie ustawienia są zapamiętywane, bo kolejne działki często mają podobny opis.
 */
export function DescGenerator({ onInsert, onClose }) {
  const [st, setSt] = useState(emptyState);
  useEffect(() => {
    getSetting('descGen', null).then((s) => s && setSt({ ...emptyState(), ...s }));
  }, []);
  const set = (patch) =>
    setSt((cur) => {
      const next = { ...cur, ...patch };
      setSetting('descGen', next);
      return next;
    });
  const setEl = (id, patch) => set({ els: { ...st.els, [id]: { ...(st.els[id] || {}), ...patch } } });
  const text = useMemo(() => buildDescription(st), [st]);
  const use = USES.find((u) => u.id === st.use);

  return (
    <div className="gen-overlay" role="dialog" aria-label="Opis z szablonu">
      <div className="gen-box">
        <div className="panel-head">
          <h2>📋 Opis z szablonu</h2>
          <button className="icon" onClick={onClose} aria-label="Zamknij">
            ✕
          </button>
        </div>
        <div className="gen-body">
          <fieldset>
            <legend>1. Sposób użytkowania</legend>
            <div className="seg">
              {ZAK.map(([k, l]) => (
                <button key={k} type="button" className={st.zak === k ? 'on' : ''} onClick={() => set({ zak: k })}>
                  {l}…
                </button>
              ))}
            </div>
            <div className="row nowrap">
              <select value={st.use} onChange={(e) => set({ use: e.target.value, par: '' })}>
                <option value="">— użytek / zagospodarowanie —</option>
                {USES.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.l}
                  </option>
                ))}
              </select>
              {use?.opts && (
                <>
                  <input list="gen-par" value={st.par} onChange={(e) => set({ par: e.target.value })} placeholder="uzupełnienie" />
                  <datalist id="gen-par">
                    {use.opts.map((o) => (
                      <option key={o} value={o} />
                    ))}
                  </datalist>
                </>
              )}
            </div>
          </fieldset>

          <fieldset>
            <legend>2. Elementy zagospodarowania („zlokalizowano…”)</legend>
            <div className="gen-els">
              {ELS.map((e) => {
                const v = st.els[e.id] || {};
                return (
                  <div key={e.id} className={`gen-el ${v.on ? 'on' : ''}`}>
                    <label className="check">
                      <input type="checkbox" checked={!!v.on} onChange={(ev) => setEl(e.id, { on: ev.target.checked })} />
                      {e.l}
                    </label>
                    {e.opts && v.on && (
                      <>
                        <input
                          list={`gen-el-${e.id}`}
                          value={v.opt || ''}
                          onChange={(ev) => setEl(e.id, { opt: ev.target.value })}
                          placeholder={e.id === 'slupy' ? 'liczba' : 'rodzaj (opcjonalnie)'}
                        />
                        <datalist id={`gen-el-${e.id}`}>
                          {e.opts.map((o) => (
                            <option key={o} value={o} />
                          ))}
                        </datalist>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <input value={st.inne} onChange={(e) => set({ inne: e.target.value })} placeholder="inne elementy, np. trzepak trwale związany z gruntem" />
          </fieldset>

          <fieldset>
            <legend>3. Dostęp do drogi</legend>
            <div className="row nowrap">
              <select value={st.rRel} onChange={(e) => set({ rRel: e.target.value })}>
                <option value="">— brak —</option>
                <option value="zj">bezpośredni zjazd z drogi</option>
                <option value="pr">działka przylega do drogi</option>
                <option value="pas">granica przylega do pasa drogowego</option>
              </select>
              <SideSelect value={st.rSide} onChange={(v) => set({ rSide: v })} />
            </div>
            <input list="gen-roads" value={st.rRoad} onChange={(e) => set({ rRoad: e.target.value })} placeholder="droga (dopełniacz), np. ekspresowej S19" />
            <datalist id="gen-roads">
              {ROADS.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </fieldset>

          <fieldset>
            <legend>4. Wody i drogi w obrębie działki</legend>
            <div className="row nowrap">
              <select value={st.wRel} onChange={(e) => set({ wRel: e.target.value })}>
                <option value="">ciek / rów – brak</option>
                <option value="pr">działka przylega do…</option>
                <option value="wo">przebiega w obrębie działki</option>
              </select>
              <SideSelect value={st.wSide} onChange={(v) => set({ wSide: v })} />
            </div>
            {st.wRel && (
              <>
                <input list="gen-waters" value={st.wName} onChange={(e) => set({ wName: e.target.value })} placeholder="nazwa (dopełniacz), np. potoku Brodek" />
                <datalist id="gen-waters">
                  {WATERS.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </>
            )}
            <label className="check">
              <input type="checkbox" checked={st.dg} onChange={(e) => set({ dg: e.target.checked })} />
              droga gruntowa w obrębie działki
            </label>
            {(st.dg || st.u2) && (
              <div className="row nowrap">
                <SideSelect value={st.dSide} onChange={(v) => set({ dSide: v })} />
                {st.dg && <input inputMode="decimal" value={st.dArea} onChange={(e) => set({ dArea: e.target.value })} placeholder="pow. [m²], np. 38" />}
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend>5. Uwagi</legend>
            <label className="check">
              <input type="checkbox" checked={st.u1} onChange={(e) => set({ u1: e.target.checked })} />
              Rozbieżność z EGiB – oznaczenie w ewidencji:
              <input className="num" value={st.u1v} onChange={(e) => set({ u1v: e.target.value })} />
            </label>
            <label className="check">
              <input type="checkbox" checked={st.u2} onChange={(e) => set({ u2: e.target.checked })} />
              Ogrodzenie należy do działki sąsiedniej (wzdłuż granicy jak wyżej)
            </label>
            <label className="check">
              <input type="checkbox" checked={st.u3} onChange={(e) => set({ u3: e.target.checked })} />
              Brak dostępu do drogi publicznej – tylko droga techniczna wzdłuż drogi ekspresowej
            </label>
            <label className="check">
              <input type="checkbox" checked={st.u4} onChange={(e) => set({ u4: e.target.checked })} />
              Teren pod przewodami linii elektroenergetycznej wysokiego napięcia
            </label>
            <textarea rows={2} value={st.free} onChange={(e) => set({ free: e.target.value })} placeholder="dowolny tekst na końcu" />
          </fieldset>
        </div>

        <div className="gen-out">
          <div className="gen-text">{text || <span className="muted">Wybierz sposób użytkowania albo elementy – opis pojawi się tutaj.</span>}</div>
          <div className="row">
            <button className="primary" disabled={!text} onClick={() => onInsert(text, 'replace')}>
              Wstaw opis
            </button>
            <button disabled={!text} onClick={() => onInsert(text, 'append')}>
              Dopisz do opisu
            </button>
            <button className="ghost" onClick={() => setSt(() => (setSetting('descGen', emptyState()), emptyState()))}>
              Wyczyść
            </button>
            <span className="muted small">{text ? `${text.length} znaków` : ''}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

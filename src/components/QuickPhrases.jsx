import { useEffect, useState } from 'react';
import { getSetting, setSetting } from '../lib/store.js';

export const DEFAULT_PHRASES = [
  'ogrodzenie z siatki',
  'ogrodzenie drewniane',
  'ogrodzenie betonowe',
  'brama wjazdowa',
  'budynek mieszkalny',
  'budynek gospodarczy',
  'drzewa owocowe',
  'drzewa liściaste',
  'krzewy',
  'żywopłot',
  'uprawa rolna',
  'łąka',
  'las',
  'rów',
  'droga dojazdowa',
  'słup energetyczny',
  'studnia',
  'bez zabudowy',
];

/** Dokleja frazę do opisu: „a” + „b” → „a, b”. */
export function appendPhrase(text, phrase) {
  const t = String(text || '').trim();
  if (!t) return phrase.charAt(0).toUpperCase() + phrase.slice(1);
  return /[,.;:]$/.test(t) ? `${t} ${phrase}` : `${t}, ${phrase}`;
}

/**
 * Szybkie opisy: dotknięcie dokleja frazę do opisu. Lista wspólna dla zdjęć i notatek,
 * zapamiętywana na tablecie; „✎” pozwala dodać własną frazę i usunąć niepotrzebne.
 */
export function QuickPhrases({ onPick, current }) {
  const [phrases, setPhrases] = useState(DEFAULT_PHRASES);
  const [edit, setEdit] = useState(false);
  const [newText, setNewText] = useState('');
  useEffect(() => {
    getSetting('quickPhrases', null).then((p) => p && setPhrases(p));
  }, []);
  const save = (list) => {
    setPhrases(list);
    setSetting('quickPhrases', list);
  };
  const add = (t) => {
    const v = String(t || '').trim().replace(/[.,;]+$/, '');
    if (!v || phrases.some((p) => p.toLowerCase() === v.toLowerCase())) return;
    save([...phrases, v]);
    setNewText('');
  };
  return (
    <div className="quick">
      <div className="chips">
        {phrases.map((p) => (
          <button
            type="button"
            key={p}
            className={`chip ${edit ? 'del' : ''}`}
            onClick={() => (edit ? save(phrases.filter((x) => x !== p)) : onPick(p))}
            title={edit ? 'Usuń z listy' : 'Dodaj do opisu'}
          >
            {edit ? '✕ ' : ''}
            {p}
          </button>
        ))}
        <button type="button" className="chip ghost" onClick={() => setEdit((v) => !v)}>
          {edit ? 'Gotowe' : '✎ lista'}
        </button>
      </div>
      {edit && (
        <div className="row nowrap">
          <input value={newText} onChange={(e) => setNewText(e.target.value)} placeholder="nowy opis do listy, np. wiata" />
          <button type="button" onClick={() => add(newText)} disabled={!newText.trim()}>
            Dodaj
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => confirm('Przywrócić domyślną listę opisów?') && save(DEFAULT_PHRASES)}
          >
            Domyślne
          </button>
        </div>
      )}
      {edit && current?.trim() && (
        <button type="button" className="ghost small" onClick={() => add(current)}>
          + dodaj obecny opis „{current.trim().slice(0, 40)}” do listy
        </button>
      )}
    </div>
  );
}

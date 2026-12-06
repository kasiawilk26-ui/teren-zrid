// Stan kopii zapasowej do wskaźnika w górnym pasku i przypomnienia „Zrób kopię”.
export const REMIND_CHANGES = 20; // przypomnienie po tylu zmianach od ostatniej kopii…
export const REMIND_MINUTES = 60; // …albo po godzinie od ostatniej kopii (gdy są niezabezpieczone zmiany)
export const FIRST_CHANGES = 5; // brak jakiejkolwiek kopii – przypomnienie po kilku wpisach

const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * @param {{changes:number, last:{at:string, kind:string}|null}} st
 * @param {number} now ms
 * @returns {{changes, lastAt, minutes, due:boolean, level:'ok'|'warn'|'danger', short:string, text:string}}
 */
export function backupStatus({ changes = 0, last = null } = {}, now = Date.now()) {
  const lastAt = last?.at ? new Date(last.at) : null;
  const minutes = lastAt ? Math.floor((now - lastAt.getTime()) / 60000) : null;
  const due = changes > 0 && (lastAt ? changes >= REMIND_CHANGES || minutes >= REMIND_MINUTES : changes >= FIRST_CHANGES);
  const level = changes === 0 ? 'ok' : due ? 'danger' : 'warn';
  const today = lastAt && new Date(now).toDateString() === lastAt.toDateString();
  const when = lastAt ? (today ? hhmm(lastAt) : `${lastAt.getDate()}.${String(lastAt.getMonth() + 1).padStart(2, '0')} ${hhmm(lastAt)}`) : '';
  const short = lastAt ? `${when}${changes ? ` · +${changes}` : ' ✓'}` : changes ? `brak kopii · +${changes}` : 'brak kopii';
  const text = lastAt
    ? `Ostatnia kopia: ${when}${last.kind === 'mail' ? ' (mailem)' : last.kind === 'auto' ? ' (automatyczna)' : ''}. Zmian od kopii: ${changes}.`
    : `Nie ma jeszcze kopii zapasowej. Zmian: ${changes}.`;
  return { changes, lastAt, minutes, due, level, short, text };
}

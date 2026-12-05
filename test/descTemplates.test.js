import { describe, it, expect } from 'vitest';
import { buildDescription, emptyState } from '../src/lib/descTemplates.js';

describe('opis z szablonu', () => {
  it('przykład z generatora: ogród + elementy + przyleganie do drogi', () => {
    const st = {
      ...emptyState(),
      use: 'ogrod',
      els: { zadrz: { on: true }, ogr: { on: true, opt: 'z siatki metalowej' }, wjazd: { on: true, opt: 'z kostki brukowej' } },
      rRel: 'pr',
      rSide: 'południowo-zachodniej',
      rRoad: 'krajowej DK 84',
    };
    expect(buildDescription(st)).toBe(
      'Całość działki stanowi część ogrodu przydomowego, zlokalizowano obszar zadrzewiony, ogrodzenie z siatki metalowej oraz wjazd na posesję z kostki brukowej.\n' +
        'Od strony południowo-zachodniej działka przylega do drogi krajowej DK 84.',
    );
  });

  it('uprawa z uzupełnieniem, zakres „Część działki”', () => {
    expect(buildDescription({ ...emptyState(), zak: 'cz', use: 'uprawa', par: 'żyto' })).toBe('Część działki stanowi uprawa rolna – żyto.');
  });

  it('pełne zdanie i pas drogi gminnej', () => {
    expect(buildDescription({ ...emptyState(), use: 'lasSP' })).toBe(
      'Nieruchomość gruntowa stanowiąca obszar zalesiony wchodzący w skład kompleksu leśnego stanowiącego własność Skarbu Państwa.',
    );
    expect(buildDescription({ ...emptyState(), use: 'pasGm' })).toMatch(/^Teren działki w całości .* – nawierzchnię asfaltową i pobocze\.$/);
  });

  it('same elementy, słupy z liczbą, droga gruntowa, uwagi', () => {
    const st = {
      ...emptyState(),
      els: { slupy: { on: true, opt: '3' } },
      dg: true,
      dSide: 'południowej',
      dArea: '38',
      u1: true,
      u3: true,
      rRoad: 'ekspresowej S19',
      free: 'Do sprawdzenia z właścicielem.',
    };
    expect(buildDescription(st)).toBe(
      'Na działce zlokalizowano 3 betonowe słupy trwale osadzone w gruncie.\n' +
        'Wzdłuż granicy południowej zlokalizowano drogę gruntową w obrębie działki (o powierzchni ok. 38 m²).\n' +
        'Jedyny dostęp komunikacyjny do działki stanowi droga techniczna przebiegająca wzdłuż drogi ekspresowej S19. Działka nie graniczy z drogą publiczną.\n' +
        'Stan faktyczny użytkowania gruntu jest rozbieżny ze stanem ujawnionym w ewidencji gruntów i budynków („dr” w EGiB).\n' +
        'Do sprawdzenia z właścicielem.',
    );
  });

  it('pusty formularz → pusty opis; ciek w obrębie działki', () => {
    expect(buildDescription(emptyState())).toBe('');
    expect(buildDescription({ ...emptyState(), wRel: 'wo', wSide: 'zachodniej', wName: 'potoku Osib' })).toBe(
      'Wzdłuż granicy zachodniej, w obrębie działki przebiega koryto potoku Osib.',
    );
  });
});

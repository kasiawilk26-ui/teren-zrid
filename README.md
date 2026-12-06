# Teren ZRID – aplikacja terenowa (PWA)

Osobna aplikacja na tablet (Galaxy Tab S7 FE, Chrome) do zbierania zdjęć i notatek z terenu
do dokumentacji ZRID. Nie jest połączona z GeoZRID. Jedynym źródłem danych jest rysunek DXF.
Działa offline, a wszystko zostaje na tablecie (IndexedDB). Dane osobowe właścicieli nie są tu potrzebne.

## Co umie

- **Rysunek DXF** (LINE, ARC, TEXT, a także LWPOLYLINE, POLYLINE i MTEXT) z pamięci tabletu. Układ wybierasz raz dla pliku
  (domyślnie PL-2000/7, EPSG:2178, lub PL-1992, EPSG:2180). Aplikacja podpowiada układ na podstawie współrzędnych.
  Kolory: pas drogowy na czerwono, czasowe zajęcie na pomarańczowo, działki na szaro, działki przed podziałem na jasnoszaro (linią przerywaną).
  Numery działek, JR i TERYT są napisami w skali rysunku. Warstwy można włączać i wyłączać.
  Podkład: domyślnie **ortofotomapa z Geoportalu (GUGiK, WMS ORTO standardowej rozdzielczości, wprost w EPSG:2178)**.
  Przycisk **Orto** na mapie włącza ją i wyłącza; w panelu Warstwy można też wybrać OSM albo brak podkładu.
  Na ortofoto linie działek są jasnożółte. Podkład działa tylko z siecią; bez sieci mapa pokazuje sam DXF.
- **Działki jako poligony** budowane tą samą metodą co w GeoZRID: obszary zamknięte przez linie warstwy `DZIALKI`
  (a gdy jej nie ma, przez linie przed podziałem, pasa i czasowego zajęcia). Numer działki pochodzi z napisu w środku obszaru
  (TERYT, numer, JR, numer przed podziałem). Wypełnienie: pas drogowy na czerwono, czasowe zajęcie na pomarańczowo.
  Na S-19 powstaje 1744 działek w mniej niż 1 s. **Dotknięcie działki** podświetla ją i pokazuje kartę: TERYT, rodzaj zajęcia, numer, JR, numer przed podziałem i powierzchnię.
  Z karty od razu otworzysz 📷 Zdjęcie albo 📝 Notatkę z wpisaną działką. Przy otwartym formularzu dotknięcie działki na mapie wpisuje jej numer.
  Gdy punkt zdjęcia leży w działce, podpowiedź „działka pod punktem” ma pierwszeństwo przed najbliższym napisem.
- **Własne kolory i widoczność warstw** (🗂 Warstwy): każda grupa warstw ma kwadracik z kolorem; jego dotknięcie otwiera próbnik.
  Tak samo zmienisz kolory wypełnienia działek (pas, czasowe, pozostałe) i ich krycie. Przycisk *Kolory domyślne* przywraca kolory początkowe.
  Kolory i włączone warstwy zapamiętują się na tablecie, także po wczytaniu nowego DXF (warstwy są rozpoznawane po nazwie).
- **Szybkie zdjęcie (osobny aparat)**: 📷 Zdjęcie od razu przechodzi w tryb wskazywania.
  1) dotknij miejsca, z którego robisz zdjęcie (punkt zostaje dokładnie tam, gdzie dotkniesz; przyciąganie do narożnika można włączyć w ⚙ Więcej opcji), 2) dotknij fotografowanej działki, 3) **✓ Zapisz i następne zdjęcie**.
  Numer zwiększa się sam (+1), a następne zdjęcie od razu czeka na dotknięcie kolejnej działki z tego samego miejsca
  (inne miejsce: *Anuluj* na pasku, potem 📍 *Wskaż na mapie*). Formularz zdjęcia nie ma pola opisu: opis działki wpisujesz
  w **📝 Notatce** działki, a w eksporcie (Excel, DXF) każde zdjęcie dostaje opis z notatki swojej działki.
  GPS, kompas, kolor, data i aparat tabletu są pod **⚙ Więcej opcji**.
- **Jedno zdjęcie – kilka działek** (np. dwie małe działki na jednym ujęciu): działka wskazana przy kierunku
  zdjęcia jest główna (pierwsza w raporcie). Potem po prostu dotknij drugiej działki na mapie (albo
  **＋ Druga działka na tym zdjęciu**) – dochodzi jako kolejna, kierunek się nie zmienia (✕ przy numerze ją usuwa).
  Inną działkę główną ustawisz przez 📍 *Wskaż na mapie* albo w ⚙ Więcej opcji. Zdjęcie jest wtedy w karcie
  obu działek, a w Excelu ma osobny wiersz dla każdej z nich: ten sam Lp. i numer, opis z notatki danej działki,
  w kolumnie *Także działki* jest druga działka. W DXF zostaje jeden punkt z obiema działkami w opisie.
- **Paski narzędzi zawsze widoczne**: po lewej kolumna z narzędziami (Rysunek, Warstwy, Szukaj, Zebrane, Z aparatu, Eksport, Projekt),
  u góry nazwa rysunku oraz 📷 Zdjęcie i 📝 Notatka. Nic się nie chowa ani nie przewija.
- **Obszary bez numeru** (np. druga część czasowego zajęcia w działce, gdzie rysunek ma numer tylko w jednym obszarze):
  po dotknięciu takiego obszaru karta pokazuje „Obszar bez numeru”. Najszybciej: **👆 Wskaż działkę na mapie** i dotknij działki
  z numerem, której częścią jest ten obszar – dostanie jej numer z dopiskiem `(2)`, a gdy `(2)` jest już zajęte – `(3)` itd.
  Można też wpisać numer ręcznie (podpowiedzi typu `3152/2 (2)` z sąsiednich numerów)
  i rodzaj zajęcia, a od tej chwili obszar działa jak działka: ma wypełnienie, można do niego dodawać zdjęcia i notatki,
  a ✎ na karcie zmienia lub usuwa numer. Nadane numery są zapamiętywane i zapisywane w projekcie.
- **💾 Projekt**: *Zapisz projekt* tworzy w Pobranych plik `projekt_teren_….zip` ze wszystkimi wpisami, zdjęciami z tabletu, numerami obszarów
  i ustawieniami. *Wczytaj projekt* pozwala dołączyć go do obecnych danych albo nimi zastąpić (np. przeniesienie tablet ↔ komputer).
  W 🗂 Warstwy: **💾 Zapisz ustawienia warstw** i **↺ Przywróć zapisane** (widoczność, kolory, podkład).
- **📧 Wysyłka mailem**: okno „Udostępnij” z dołączonymi `zdjecia_….csv` i `notatki_….csv` (Excel) oraz `teren_…_dxf.txt`
  (w biurze zmień końcówkę na .dxf dla EwMapy). Temat i treść są wpisane. Chrome nie pozwala dołączać ZIP ani XLSX,
  dlatego pełna paczka ZIP zapisuje się dodatkowo w Pobranych.
- **📋 Opis działki z szablonu** (tylko w notatce przypiętej do działki, np. dotknij działki, potem 📝 Notatka): generator opisu działki przeniesiony z pliku *szablony_opisow_dzialek.html*
  (opisy.xlsx, Domaradz–Lutcza). Ma 5 części: sposób użytkowania (Całość / Działkę / Część działki stanowi… + użytek),
  elementy zagospodarowania („zlokalizowano…”, z rodzajem), dostęp do drogi, wody i drogi w obrębie działki oraz uwagi.
  Opis składa się na żywo, a **Wstaw opis** albo **Dopisz do opisu** przenosi go do pola *Opis*. Ostatnie ustawienia są zapamiętywane,
  bo sąsiednie działki mają zwykle podobny opis. W polu drogi jest podpowiedź „ekspresowej S19”.
- **Gotowe opisy** pod polem *Opis* (zdjęcia i notatki): dotknięcie dokleja frazę, np. „Ogrodzenie z siatki, brama wjazdowa”.
  Przycisk **✎ lista** pozwala dodać własną frazę (także obecny opis) albo usunąć zbędne. *Domyślne* przywraca listę początkową.
  Lista jest zapamiętana na tablecie. To wygodniejsze niż dyktowanie, które w terenie myli słowa.
- **Karta działki ze zdjęciami i notatkami**: po dotknięciu działki karta na dole pokazuje listę jej zdjęć
  (kolor, Z00x, numer z aparatu, kierunek, opis) i notatek. Dotknięcie pozycji otwiera ją do podglądu lub poprawki.
  Na mapie pojawiają się wtedy strzałki kierunków zdjęć tej działki.
- **Strzałka kierunku podczas wskazywania**: w formularzu zdjęcia mapa pokazuje na żywo przerywaną strzałkę z miejsca,
  w którym stoisz, z kątem w stopniach. Działa przy 🎯, kompasie i kierunku wpisanym ręcznie.
- **Obrót mapy i północ**: mapę obracasz dwoma palcami. Przycisk **N** (strzałka wskazuje północ) ustawia ją z powrotem północą do góry.
  Napisy z DXF i strzałki kierunku zdjęć obracają się razem z mapą.
- **Kolor znacznika zdjęcia**: w formularzu zdjęcia jest paleta 8 kolorów. Kolor widać na mapie, w Excelu (kolumna *Kolor*)
  i w DXF (kolor punktu, strzałki i opisu, do EwMapy). Kolejne ujęcie z tego miejsca dziedziczy kolor.
- **GPS**: kropka z kołem dokładności, przycisk ◎ („do mnie”). **Szukaj** po numerze działki, JR (np. `G1009`) i TERYT.
- **Zdjęcie**: z aparatu tabletu albo sam numer zdjęcia z osobnego aparatu. Do tego punkt (z GPS albo wskazany na mapie)
  i kierunek (z kompasu tabletu albo wpisany ręcznie). Działka jest podpowiadana z najbliższych numerów
  (pierwszeństwo ma TERYT) i można ją zmienić. Na koniec opis i data.
- **Numery zdjęć z osobnego aparatu: wpis ręczny**. Wybierz 📷 Zdjęcie, potem **Osobny aparat** i wpisz numer, np. `DSC_0123`.
  Możesz też wpisać zakres `DSC_0123-0131` (albo krócej `DSC_0123-31`) lub kilka numerów po przecinku.
  Każdy numer dostaje osobny wiersz z tą samą działką, punktem, kierunkiem i opisem.
  Następny numer podpowiada się sam (+1 od ostatnio wpisanego), a przycisk **+1** dodaje kolejny.
  Punkt jest opcjonalny: bez niego numery trafiają w miejsce numeru działki na rysunku.
  Bezpośrednie połączenie z aparatem po Wi-Fi poczeka, aż będzie znany model aparatu (wymaga aplikacji Android).
- **Zdjęcia z narożnika kilku działek** (typowa praca w terenie):
  1. *Wskaż na mapie*: **pierwsze dotknięcie** to miejsce, z którego robisz zdjęcia (przyciąga się do najbliższego **narożnika działki**),
     **drugie dotknięcie** (od razu, bez dodatkowego przycisku) to fotografowana działka, z której biorą się działka i kierunek ze strzałką.
     (przycisk *bez przyciągania* to cofa). Przy pozycji z GPS jest przycisk **⌖ Na narożnik (x m)**.
  2. **🎯 Wskaż na działce**: dotknij fotografowanej działki. Ustawiają się wtedy **działka i kierunek** (azymut od narożnika do wskazanego punktu).
     Przy otwartym formularzu wystarczy też zwykłe dotknięcie działki na mapie. Kompas jest opcją dodatkową.
  3. **↻ Zapisz i kolejne ujęcie z tego miejsca**: następne zdjęcie z tego samego punktu, z kolejnym numerem (+1).
     Dotykasz następnej działki i zapisujesz.
  - **Jeden opis na działkę:** przy kolejnych zdjęciach tej samej działki opis uzupełnia się sam (ostatni wpisany dla niej).
    Nowa działka zaczyna od pustego opisu.
- **Numery zdjęć z galerii tabletu**. Do aplikacji trafiają **tylko numery zdjęć** (np. `DSC_0123`), a nie same zdjęcia.
  Aparat połączony z tabletem przesyła zdjęcia do galerii aplikacją producenta (Camera Connect, SnapBridge itp.).
  Aplikacja terenowa odczytuje z nich nazwę pliku i godzinę (EXIF), nic nie kopiuje i nie łączy się z aparatem bezpośrednio. Przebieg pracy:
  1. Na początku sesji wybierz **🔢 Z aparatu**, potem **🕒 Pokaż zegar** i zrób aparatem zdjęcie ekranu tabletu.
  2. Przy ujęciach wybierz 📷 Zdjęcie, potem **Osobny aparat**. W ten sposób zapisujesz **stanowisko**: punkt, kierunek, działkę, opis i godzinę.
     Numer zdjęcia jest opcjonalny.
  3. Wybierz **🔢 Z aparatu**, potem *Odczytaj numery zdjęć z galerii* (można zaznaczyć wiele).
     Każdy numer jest przypisany do najbliższego w czasie stanowiska. Domyślny limit to 10 minut.
     Każdy numer możesz też przypisać **od razu do działki** albo zmienić przypisanie ręcznie.
     Numery już zapisane w aplikacji są oznaczone i nie są przypisywane drugi raz.
  4. Zdjęcie zegara oznacz przyciskiem 🕒 i potwierdź godzinę widoczną na zdjęciu. Program wtedy sam poprawi przesunięcie zegara aparatu.
     Przesunięcie możesz też wpisać ręcznie, np. `-1:05`.
  5. Gdy zdjęcie nie ma godziny w EXIF, program przypisuje je po numerze wpisanym przy stanowisku (np. `42` pasuje do `DSC_0042`)
     albo po dacie w nazwie pliku. Pozostałe przypisujesz ręcznie.
  6. Każdy numer to osobny wiersz w Excelu i w DXF, z punktem, kierunkiem, działką i opisem stanowiska.
     Numer przypisany tylko do działki trafia w miejsce numeru działki na rysunku. Pliki zdjęć zostają w aparacie i w galerii, a do ZIP nie trafiają.
- **Notatka / oględziny**: rodzaj (ogrodzenie, drzewa, budynek, uprawy, inne), opis, data.
  Przypinasz ją do punktu albo tylko do działki. W drugim przypadku trafia w miejsce numeru działki.
- **Eksport**: plik `teren_RRRR-MM-DD_GGMM.zip` z zawartością:
  - `teren.xlsx`: arkusze *Zdjęcia*, *Notatki* i *Info*. Kolumny: Lp., Działka, X (północ), Y (wschód), kierunek, opis, data,
    plik zdjęcia, źródło i dokładność GPS.
  - `teren.dxf`: R12 (AC1009), warstwy `TEREN_ZDJECIA` (punkt, strzałka kierunku, opis) i `TEREN_NOTATKI`.
    Polskie znaki są transliterowane, kodowanie latin1. Kod 10 to wschód, kod 20 to północ, jak w rysunku wejściowym.
  - `zdjecia/Z001_<działka>.jpg`: nazwy takie same jak w Excelu.
  - `dane.json`: kopia zapasowa wszystkich wpisów.

## Kopiowanie zdjęć do folderów działek (w biurze)

Skrypt `scripts\kopiuj-zdjecia-do-dzialek.ps1` kopiuje zdjęcia przypisane w raporcie do folderu każdej działki.
Zdjęcie przypisane do dwóch działek trafia do folderów obu.
Uruchamia się go dwuklikiem na `scripts\kopiuj-zdjecia-do-dzialek.cmd` i wskazuje pliki w okienkach:

1. **Raport**: ZIP z eksportu, rozpakowany folder eksportu (z `dane.json`) albo `zdjecia_….csv` z maila.
2. **Folder zdjęć z aparatu**: przeszukiwany razem z podfolderami. Zdjęcia z tabletu są brane z ZIP-a.
   Numer z aplikacji (`DSC_0042`) łączy się ze wszystkimi plikami o tej nazwie (np. `DSC_0042.JPG` i `.NEF`).
   Sam numer (`0042`) też się dopasuje.
3. **Plik ścieżek** (`.xlsx` lub `.csv`) z kolumnami **Działka** i **Folder**.
   Rozpoznaje też kolumny z bazy protokołów: `ID DZIAŁKI` oraz `FolderPath` + `fileName`.
   Jeśli w tym okienku klikniesz *Anuluj*, skrypt utworzy obok raportu wzór `sciezki_dzialek.csv` z działkami, które mają zdjęcia.
   Wpisz w nim ścieżki i uruchom skrypt jeszcze raz.

Zasady działania:

- Skrypt tylko **kopiuje**, więc oryginały zostają na miejscu.
- Nic nie jest nadpisywane. Ten sam plik, który już leży w folderze, jest pomijany, dlatego można uruchamiać skrypt wielokrotnie.
  Inny plik o tej samej nazwie dostaje dopisek ` (2)`.
- Skrypt nie zakłada brakujących folderów działek.
- Przed kopiowaniem pyta o zgodę (T/N).
- Wynik każdego zdjęcia zapisuje w `kopiowanie_zdjec_<data>.csv` obok raportu:
  skopiowano, już jest, brak ścieżki, brak pliku, kilka plików o tej nazwie.

Opcje przy uruchamianiu z PowerShella:

- `-Proba`: pokazuje, co zostałoby skopiowane, ale niczego nie kopiuje.
- `-Podfolder "zdjęcia teren"`: zapisuje zdjęcia w podfolderze folderu działki.
- `-UtworzFoldery`: zakłada brakujące foldery działek.

## Instalacja na tablecie (Galaxy Tab S7 FE)

GPS, kompas i instalacja aplikacji działają tylko pod adresem **https** (albo `localhost`).
Najpierw trzeba więc opublikować aplikację (patrz niżej, „Publikacja”).

1. Na tablecie otwórz **Chrome** i wejdź na adres aplikacji (**https://kasiawilk26-ui.github.io/teren-zrid/**).
2. Menu **⋮**, potem **Dodaj do ekranu głównego**, potem **Zainstaluj**. Na pulpicie pojawi się ikona „Teren”.
3. Uruchom aplikację z ikony. Przy pierwszym użyciu:
   - pozwól na **lokalizację** (przycisk ◎). W ustawieniach Androida włącz *Lokalizacja → Dokładna*.
   - pozwól na **aparat**, gdy pojawi się pytanie przy pierwszym zdjęciu.
4. **📂 Rysunek**, potem *Wybierz plik DXF z tabletu*. Wskaż `WarstwyOstateczne.DXF` (np. z Pobranych),
   sprawdź układ (2178) i naciśnij *Pokaż na mapie*. Rysunek zostaje w pamięci, więc nie trzeba go wczytywać ponownie.
5. Raz uruchom aplikację **z siecią**. Od tej pory działa bez internetu (bez podkładu mapy).
6. Kompas: przed wyjazdem skalibruj go (ruch „ósemką” tabletem). Kierunek to azymut osi tylnego aparatu.

**„Brak zgody na lokalizację”** – sprawdź po kolei:
1. Android: przeciągnij górny pasek w dół i włącz **Lokalizację**.
   W *Ustawienia → Lokalizacja* ustaw też dokładną lokalizację (Usługi lokalizacji → Dokładność lokalizacji Google: wł.).
2. Uprawnienie Chrome: *Ustawienia → Aplikacje → Chrome → Uprawnienia → Lokalizacja* → **Zezwalaj tylko podczas używania aplikacji**
   i włącz **Używaj dokładnej lokalizacji**.
3. Zgoda dla strony: Chrome → **⋮ → Ustawienia → Ustawienia witryn → Lokalizacja**. Jeśli `kasiawilk26-ui.github.io` jest na liście
   *Zablokowane*, dotknij jej i wybierz **Zezwalaj**. W zwykłej karcie Chrome to samo jest pod ikoną kłódki obok adresu.
4. Wróć do aplikacji i naciśnij **◎**. Aplikacja zapyta jeszcze raz. Gdy pojawi się okno, wybierz *Zezwalaj podczas korzystania z aplikacji*.

Po pracy wybierz **📦 Eksport**, potem *Przygotuj paczkę ZIP*, potem *Zapisz do Pobranych*.
Plik przenieś do biura kablem USB, przez pocztę albo dysk. Dane zostają na tablecie, dopóki nie usuniesz ich przyciskiem na dole panelu eksportu.

> Uwaga: nie czyść danych Chrome dla tej strony. Usunęłoby to zebrane zdjęcia i notatki.
> Aplikacja prosi przeglądarkę o „trwałe przechowywanie”, ale eksport ZIP to jedyna pewna kopia.

## Praca na komputerze (dla dewelopera)

Node jest w `..\planowanie  zawiadomień\.tools\node`. Skrypt sam go znajduje:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1
```

Serwer startuje pod http://localhost:5180. Z przełącznikiem `-Preview` budowana jest wersja z service workerem (port 5181).

Testy: `npm test` (parser DXF, eksport ZIP/XLSX/DXF, kompas, układy). Test na prawdziwym rysunku S-19
korzysta z kopii w `test-dane/WarstwyOstateczne.DXF`. Ten folder jest poza repozytorium i test go pomija, jeśli pliku nie ma.

Budowanie wersji do publikacji: `npm run build` (wynik w `dist/`, ścieżki względne, działa w podkatalogu).

## Publikacja (https)

Aplikacja jest opublikowana na **GitHub Pages**: **https://kasiawilk26-ui.github.io/teren-zrid/**
(repozytorium publiczne `kasiawilk26-ui/teren-zrid`: kod na gałęzi `main`, zbudowana strona na gałęzi `gh-pages`).

Aktualizacja po zmianach w kodzie (testy, budowa i wysłanie na `gh-pages`):

```powershell
git push; powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1
```

Tablet pobierze nową wersję przy następnym uruchomieniu z siecią. Pojawi się wtedy pasek „Jest nowa wersja aplikacji”, a po naciśnięciu „Odśwież” zacznie działać nowa wersja.

Aplikacja nie wysyła żadnych danych. Na GitHub jest tylko kod programu, a rysunek, zdjęcia i notatki zostają na tablecie.

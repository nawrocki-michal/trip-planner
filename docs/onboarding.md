# Onboarding: drzewo pytań i brief podróży

Onboarding zbiera założenia podróży i zamienia je w **brief**, z którego powstaje plan i aplikacja. To on decyduje o jakości wyniku: bez pytania o dietę nie powstanie moduł „Jedzenie”, bez pytania o poziom jazdy plan nart będzie generyczny.

Dokument opisuje: zasady, etapy, wszystkie pytania (rdzeń, gałęzie, ograniczenia, styl), pułapki kierunku, wnioskowanie, brief i sposób wyboru kolejnych pytań.

---

## 1. Zasady

1. **Scenariusz trzyma serwer, nie model.** Kolejność i zakres pytań wynikają z logiki serwera (`get_next_questions`). Model zadaje je naturalnym językiem, ale nie decyduje, o co pytać. Dzięki temu każdy użytkownik dostaje ten sam poziom prowadzenia.
2. **Najpierw wartość, potem pytania.** Po rdzeniu (dokąd, kiedy, kto) i ewentualnych linkach użytkownik od razu widzi coś konkretnego: mapę miejsc z inspiracji albo zarys dni. Dalsze pytania mają wtedy widoczny cel.
3. **Maksymalnie 4 pytania na rundę**, pogrupowane tematycznie, najlepiej jako widget z gotowymi odpowiedziami.
4. **Zawsze jest wyjście:** „nie wiem” albo „zaproponuj”. Wtedy pole dostaje wartość domyślną ze statusem `assumed`.
5. **Wnioskuj i potwierdzaj zamiast pytać.** Jeśli coś da się wywnioskować (z linków, rezerwacji, sezonu), pytanie zmienia się w potwierdzenie: „Widzę, że…, dobrze?”.
6. **Domyślne wartości są jawne.** Każde założenie widać w briefie i da się je zmienić.
7. **Organizator mówi za grupę.** Nie ma ankiet dla współtowarzyszy (poza MVP). Różnice w grupie zbieramy pytaniem do organizatora i odwzorowujemy w wariantach A/B/C.
8. **Pytamy o to, o czym ludzie nie myślą.** Pułapki kierunku (winiety, obowiązkowe ubezpieczenia, wizy) są częścią onboardingu i od razu trafiają na listę przed wyjazdem.

---

## 2. Etapy

| Etap        | Warunek wejścia                                                                           | Co widzi użytkownik                                                         |
| ----------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `draft`     | `start_trip`                                                                              | Pierwsze pytania rdzenia                                                    |
| `core_done` | R1–R3 uzupełnione                                                                         | **Pierwsza wartość**: mapa miejsc z linków albo zarys dni + kolejne pytania |
| `details`   | Wybrany typ wyjazdu (R6)                                                                  | Pytania z gałęzi typu, ograniczeń, stylu                                    |
| `ready`     | Wszystkie pola wymagane mają status `confirmed`, `inferred` lub `assumed` (zaakceptowane) | Karta briefu z przyciskiem „Generuj plan”                                   |
| `generated` | Plan zapisany                                                                             | Podgląd aplikacji, publikacja                                               |

Brief można edytować na każdym etapie. Zmiana pola po `generated` oznacza do przeliczenia tylko te dni lub moduły, które od niego zależą.

---

## 3. Rdzeń (R) – zawsze, w tej kolejności

| ID  | Pytanie                                                         | Pole briefu                                              | Typ odpowiedzi                                                                                                 | Wymagane                 |
| --- | --------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------ |
| R1  | Dokąd jedziesz?                                                 | `destination`                                            | tekst; opcja „jeszcze nie wiem”                                                                                | tak                      |
| R2  | Kiedy? Czy daty są stałe?                                       | `dates.start`, `dates.end`, `dates.flexible`             | kalendarz; „tylko miesiąc”                                                                                     | tak                      |
| R3  | Kto jedzie?                                                     | `party.adults`, `party.children[] (wiek)`, `party.notes` | liczniki + wiek dzieci                                                                                         | tak                      |
| R3a | Czy ktoś z ekipy ma inne potrzeby: dietę, poziom, ograniczenia? | `party.special_needs`                                    | tak/nie → otwiera O1/O2 i pytania z gałęzi per osoba                                                           | tak                      |
| R4  | Skąd i czym dojeżdżacie?                                        | `travel.origin`, `travel.mode`                           | miasto + samolot / auto / pociąg / autobus / na miejscu                                                        | tak                      |
| R5  | Czy masz już nocleg? Gdzie?                                     | `stays[]` (miejsce, daty, adres)                         | zarezerwowany / szukam / kilka baz                                                                             | tak (może być `assumed`) |
| R6  | Jaki to wyjazd?                                                 | `trip_types[]`                                           | wielokrotny wybór: narty, city break, plaża, road trip, natura/trekking, kulinarny, wydarzenie (koncert, mecz) | tak                      |

**Gałąź „jeszcze nie wiem” (R1):** jeśli użytkownik nie ma celu, prosimy o linki lub opis klimatu („ciepło, jedzenie, morze”). Miejsca z inspiracji grupujemy po regionach i proponujemy 2–3 kierunki. Dopiero wybór kierunku zamyka R1.

**Gałąź „tylko miesiąc” (R2):** serwer od razu przyjmuje tydzień od pierwszej soboty miesiąca (albo podaną długość) jako `assumed` i nie dopytuje – model mówi o tym użytkownikowi, który może podać prawdziwe daty w każdej chwili. „Nie wiem” bez miesiąca: tydzień w przyszłym miesiącu. Zob. `docs/flow-rozmowy.md`.

**Dzieci w R3** automatycznie włączają gałąź T-KIDS, niezależnie od R6.

---

## 4. Punkt pierwszej wartości

Po R1–R3 (i R6, jeśli podano od razu), zanim padną kolejne pytania:

- jeśli są linki z inspiracji → mapa z miejscami do potwierdzenia (widget `places_review`),
- jeśli nie ma linków → szkic struktury wyjazdu: „7 dni: 1 dzień dojazdu, 5 na miejscu, 1 powrót” + 3–5 punktów, które zwykle robi się w tym miejscu,
- zawsze → zachęta do wklejenia linków z TikToka lub Instagrama, jeśli użytkownik ich nie podał.

---

## 5. Gałęzie typów wyjazdu (T)

Każda gałąź ma pytania obowiązkowe (★) i opcjonalne. Pytania „per osoba” zadajemy jako jedną listę dla całej grupy („Ania: narty, czerwone; Tomek: deska, niebieskie”).

### T-SKI (narty)

- ★ Narty czy deska? (per osoba)
- ★ Poziom: niebieskie / czerwone / czarne / poza trasą (per osoba)
- ★ Karnet: który region lub „pomóż wybrać”
- Sprzęt: własny / wypożyczenie (→ moduł checklist, punkt w dniu przyjazdu)
- Szkółka lub instruktor?
- Jazda cały dzień czy z przerwami (spa, muzea, après-ski)?
- Snowpark, freeride, długie zjazdy – co cieszy najbardziej?

→ włącza: przewyższenia, kolory tras jako chipy, warianty dni z innymi ośrodkami, moduł `info_cards` (godziny wyciągów, tłok, pogoda).

### T-CITY (city break)

- ★ Co Was interesuje? muzea, architektura, jedzenie, życie nocne, zakupy, punkty widokowe (wielokrotny)
- ★ Poruszanie się: pieszo / komunikacja / auto
- Bilety, które trzeba zarezerwować wcześniej (→ checklist z terminami)
- Ile godzin dziennie zwiedzania, a ile luzu?

→ włącza: dzielnice jako „obszar” dnia, moduł `tickets` (rezerwacje z wyprzedzeniem).

### T-BEACH (plaża)

- ★ Ile dni typowo plażowych, a ile wycieczek?
- Rodzaj plaży: piasek, spokojna woda, dla dzieci, dzika
- Sporty wodne, nurkowanie, rejsy?

→ włącza: warianty „plaża / wycieczka / deszcz”.

### T-ROAD (road trip)

- ★ Trasa: z A do B czy pętla? Punkty obowiązkowe?
- ★ Maks. godzin jazdy dziennie
- ★ Auto własne czy wynajem? (wynajem → checklist: prawo jazdy międzynarodowe, karta kredytowa)
- Ilu kierowców?
- Noclegi zarezerwowane po drodze czy na bieżąco?

→ włącza: moduł `route` dla każdego odcinka, dni z „bazą” zmieniającą się w czasie.

### T-NATURE (natura, trekking)

- ★ Kondycja: max km i przewyższenie dziennie
- ★ Doświadczenie górskie (szlaki oznakowane / wymagające / ferraty)
- Sprzęt własny?
- Noclegi w schroniskach?

→ włącza: profile wysokości, `info_cards` z bezpieczeństwem i pogodą, warianty „pogoda dobra / zła”.

### T-FOOD (kulinarny)

- ★ Kuchnie i doświadczenia: street food, fine dining, targi, lekcje gotowania, winnice
- Budżet na jedzenie
- Rezerwacje z wyprzedzeniem (→ checklist)

→ włącza: moduł `food` także bez ograniczeń dietetycznych.

### T-EVENT (wydarzenie)

- ★ Jakie wydarzenie, kiedy, gdzie?
- Bilety już kupione?

→ wydarzenie jako stały punkt (`fixed`), reszta planu wokół niego.

### T-KIDS (z dziećmi, włączane automatycznie przez R3)

- ★ Wiek dzieci (z R3), drzemki i pory snu
- ★ Wózek / nosidło
- Maks. czas przejazdu bez przerwy
- Atrakcje dla dzieci: place zabaw, zoo, aquaparki

→ wpływa na tempo, pory dnia, długość przejazdów, listę rzeczy do zabrania.

---

## 6. Ograniczenia (O)

| ID  | Pytanie                                                                     | Pole                   | Włącza                                     |
| --- | --------------------------------------------------------------------------- | ---------------------- | ------------------------------------------ |
| O1  | Dieta, alergie, nietolerancje? (per osoba)                                  | `constraints.diet[]`   | `food`, `phrases`                          |
| O2  | Ograniczenia ruchowe lub zdrowotne?                                         | `constraints.mobility` | filtrowanie miejsc, tempo, `info_cards`    |
| O3  | Budżet: ogólny, dzienny albo poziom (oszczędnie / średnio / bez ograniczeń) | `budget`               | dobór miejsc, warianty                     |
| O4  | Zwierzęta?                                                                  | `constraints.pets`     | noclegi, miejsca, checklist                |
| O5  | Języki, którymi się porozumiewacie                                          | `party.languages`      | `phrases` (gdy język kraju nie jest znany) |

O1 i O2 zadajemy tylko, gdy R3a = tak, albo jako jedno szybkie pytanie zbiorcze („Dieta, alergie, coś, o czym mam pamiętać?”).

---

## 7. Styl (S)

| ID  | Pytanie                                          | Pole                  | Domyślnie (`assumed`)       |
| --- | ------------------------------------------------ | --------------------- | --------------------------- |
| S1  | Tempo: spokojne / zrównoważone / intensywne      | `style.pace`          | zrównoważone                |
| S2  | Kiedy startujecie dzień?                         | `style.day_start`     | 9:00                        |
| S3  | Jak bardzo przeszkadzają Wam tłumy?              | `style.crowds`        | średnio                     |
| S4  | Jak ważne jest jedzenie?                         | `style.food_priority` | średnio                     |
| S5  | Plan sztywny czy z opcjami do wyboru na miejscu? | `style.variants`      | 3 warianty dziennie (A/B/C) |

Styl ma wartości domyślne, więc nie blokuje `ready`. Pytamy o niego, jeśli zostało miejsce w rundzie, albo pokazujemy założenia w briefie.

---

## 8. Co użytkownik już ma (M)

| ID  | Pytanie                                       | Pole             | Uwagi                                                                   |
| --- | --------------------------------------------- | ---------------- | ----------------------------------------------------------------------- |
| M1  | Masz potwierdzenia rezerwacji? Wklej je.      | `bookings[]`     | loty, hotele, bilety → stałe punkty planu, R4/R5 mogą zostać `inferred` |
| M2  | Masz zapisane TikToki lub posty z Instagrama? | `inspirations[]` | pipeline z `docs/architecture.md`                                       |
| M3  | Miejsca, które koniecznie chcesz zobaczyć?    | `must_see[]`     | trafiają do planu z priorytetem                                         |
| M4  | Czego chcesz uniknąć?                         | `must_avoid[]`   | filtrowanie                                                             |

M1 i M2 proponujemy jak najwcześniej (najlepiej już przy R1), bo zasilają wnioskowanie i skracają resztę onboardingu.

---

## 9. Pułapki kierunku (P)

Reguły po stronie serwera, uruchamiane przez kombinację: kraj, środek transportu, sezon, typ wyjazdu, skład grupy. Każda reguła daje **pytanie** (jeśli odpowiedź zmienia plan) albo **punkt listy przed wyjazdem** (jeśli to tylko rzecz do załatwienia).

Format reguły:

```yaml
id: at-vignette
when:
  transit_countries: [AT]
  travel.mode: car
then:
  checklist:
    title: Austriacka winieta cyfrowa
    note: Kupiona online działa dopiero po 18 dniach. Na stacji działa od razu.
    due: before_departure
  sources: [<url>]
```

Przykłady reguł na start: winiety (AT, CH, CZ, SK, SI, HU), opłaty za autostrady (IT, FR, HR), obowiązkowe OC na stoku (IT), opony zimowe i łańcuchy (AT, IT, FR w sezonie), wizy i ESTA/ETIAS, wtyczki elektryczne, waluta i płatności kartą, napiwki, prawo jazdy międzynarodowe przy wynajmie, rezerwacje z wyprzedzeniem dla popularnych atrakcji.

Reguły kuratorskie są źródłem prawdy. Model może proponować dodatkowe pułapki z researchu, ale każda musi mieć źródło (trafia do modułu `sources`).

---

## 10. Wnioskowanie (W)

| Źródło             | Co wnioskujemy                                                           | Jak potwierdzamy                                                 |
| ------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Linki z inspiracji | kierunek (R1), typy wyjazdu (R6), priorytet jedzenia (S4), must-see (M3) | „8 z 10 filmików jest o jedzeniu. Jedzenie ma być priorytetem?”  |
| Rezerwacje (M1)    | daty (R2), dojazd (R4), nocleg (R5), stałe punkty                        | „Lot o 6:40, więc pierwszy dzień zaczynamy od południa, dobrze?” |
| Daty + kierunek    | sezon, pogoda, zamknięte atrakcje                                        | „W lutym w Dolomitach: narty?”                                   |
| Nocleg             | „baza” dni, promień wycieczek                                            | „Nocleg w Bruneck, więc plan wokół Kronplatz?”                   |
| Skład grupy        | T-KIDS, tempo                                                            | widoczne w briefie                                               |

Pole wywnioskowane ma status `inferred` i wymaga jednego kliknięcia potwierdzenia (albo zostaje zaakceptowane razem z całym briefem).

---

## 11. Brief

Każde pole briefu ma wartość i status:

| Status      | Znaczenie                                             |
| ----------- | ----------------------------------------------------- |
| `unknown`   | brak danych                                           |
| `assumed`   | wartość domyślna, pokazana w briefie                  |
| `inferred`  | wywnioskowana z linków / rezerwacji, do potwierdzenia |
| `confirmed` | podana lub potwierdzona przez użytkownika             |

**Kompletność** (pasek w karcie briefu) = ważona suma pól wymaganych dla tej podróży, gdzie `confirmed` = 1, `inferred` = 0,8, `assumed` = 0,5, `unknown` = 0. Zbiór pól wymaganych = rdzeń ∪ pola ★ z aktywnych gałęzi ∪ pola wymagane przez aktywne moduły.

**Bramka `ready`:** żadne pole wymagane nie jest `unknown`. Pola `assumed` i `inferred` są widoczne w karcie briefu; kliknięcie „Generuj plan” oznacza ich akceptację.

---

## 12. Wybór kolejnych pytań (`get_next_questions`)

1. Zbierz pola wymagane ze statusem `unknown`, potem `inferred` (do potwierdzenia), potem opcjonalne wpływające na aktywne moduły.
2. Oceń każde pole: `score = blokuje_etap × 3 + liczba_zależnych_modułów + łatwość_odpowiedzi`.
3. Weź do 4 pól z najwyższym wynikiem, preferując pola z tej samej grupy (jedna runda = jeden temat).
4. Zwróć pytania w formie gotowej do widgetu (typ, opcje, wartość domyślna) **i** jako tekst dla hostów bez MCP Apps.

Odpowiedź narzędzia zawiera też `stage`, `completeness` i krótką instrukcję dla modelu, np. „Zadaj poniższe pytania jednym komunikatem. Nie dodawaj własnych.”

---

## 13. Mapowanie pól na moduły aplikacji

| Moduł                   | Włącza się, gdy                                      | Wymaga pól                          |
| ----------------------- | ---------------------------------------------------- | ----------------------------------- |
| `plan` (dni + warianty) | zawsze                                               | R1–R6, S1, S5                       |
| `checklist`             | zawsze                                               | wyniki reguł P, M1, sprzęt z gałęzi |
| `food`                  | O1 niepuste lub T-FOOD lub S4 = wysoko               | O1, O3, R1                          |
| `phrases`               | O1 niepuste lub język kraju ≠ `party.languages`      | O1, O5, R1                          |
| `route`                 | R4 = auto lub T-ROAD                                 | R4, liczba kierowców                |
| `info_cards`            | zawsze (treść zależy od typu)                        | R6, R1                              |
| `places` + mapa         | M2 lub M3 niepuste                                   | inspiracje, must-see                |
| `tickets`               | T-CITY, T-EVENT lub reguły P z rezerwacjami          | M1                                  |
| `offers` (Propozycje)   | R5 = szukamy noclegu lub (O3 z kwotą i R4 = samolot) | R5, O3 (budżet na osobę), R4        |
| `sources`               | zawsze, gdy treść zawiera fakty z researchu          | –                                   |

---

## 14. Przykład: Kronplatz 2027

```
U: Jedziemy na narty w Dolomity w lutym, 4 osoby.
   → R1 Dolomity (do zawężenia), R2 luty → przyjęte 6–13.02 [assumed], R3 4 dorosłych, R6 narty [inferred]

Runda 1 (widget, dojazd): skąd i czym, nocleg (+ „przyjąłem 6–13 lutego, zmień, jeśli znacie daty”)
   → 13–20.02, Poznań, auto, Bruneck (zarezerwowany)
   → wniosek: baza Bruneck → Kronplatz [inferred]

Pierwsza wartość: zarys 7 dni (dojazd, 5 dni na stoku, powrót) + mapa ośrodków w zasięgu

Runda 2 (T-SKI, per osoba): narty/deska, poziom, karnet
   → 2× narty czerwone, 1× deska czerwone, 1× deska niebieskie; karnet: „pomóż wybrać”

Runda 3 (R3a + O1): „Ktoś ma dietę lub inne potrzeby?”
   → celiakia (1 osoba) → włącza food + phrases

Pułapki (bez pytań, od razu na listę): winieta AT, Brenner, OC na stoku IT, opony zimowe,
łańcuchy, potwierdzenie diety w hotelu

Brief 92% → styl assumed (zrównoważone, 3 warianty) → „Generuj plan”
```

---

## 15. Hosty bez MCP Apps

Każde narzędzie onboardingu zwraca też tekst. Pytania są wtedy ponumerowane, z opcjami w nawiasach, a model prosi o odpowiedź w jednej wiadomości. Brief jako lista „pole: wartość (status)”.

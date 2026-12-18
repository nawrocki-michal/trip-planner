# 03 · Onboarding (`packages/onboarding`)

Logika jest w kodzie, a **treść – pytania, reguły, wnioskowanie – w danych YAML**, walidowanych Zodem przy starcie (literówka w danych = błąd startu i czerwony test).

## Dane

### `data/questions.yaml`

```yaml
fields: # etykiety pól briefu (karta briefu, tekst dla modelu)
  destination: { pl: Kierunek }
groups: # tematy rund; weight dokłada się do wyniku każdego pytania
  core: { order: 1, weight: 3, label: { pl: Podstawy } }
questions:
  - id: R4 # identyfikatory jak w docs/onboarding.md (R*, T-SKI-*, O*, S*, M*)
    group: logistics
    fields: [travel.origin, travel.mode]
    required: true # ★ – wymagane, gdy `when` jest spełnione
    when: { field: travel.mode, eq: car } # opcjonalny warunek
    kind: single # text | date_range | party | single | multi | per_person | boolean | number | list | stays | route
    ease: 3 # 0–3, łatwość odpowiedzi
    text: { pl: Skąd i czym jedziecie? }
    hint: { pl: … }
    options: [{ value: car, label: { pl: auto } }]
    default: … # na „nie wiem / zaproponuj”
    assume: true # wypełnij domyślną wartością jako `assumed` bez pytania (styl)
derivations: # deterministyczne skutki odpowiedzi
  - when: { field: party.special_needs, eq: false }
    set: { constraints.diet: [], constraints.mobility: "", constraints.pets: [] }
```

### Język warunków (`conditions.ts`)

Liść: `{ field: <id pola> | fact: <fakt>, eq | ne | in | includes | includes_any | non_empty | known | gte | lte }`; złożenia: `all`, `any`, `not`. Fakty liczy `facts.ts` (nie są zapisywane): `countries` (cel ∪ tranzyt), `dest_countries`, `transit_countries`, `abroad`, `months`, `winter` (XI–IV), `dest_ehic`, `dest_non_eu`, `dest_plugs`, `dest_foreign_currency`, `dest_currency`, `has_kids`, `has_diet`, `diet_label`. `FACT_FIELDS` mówi, z jakich pól powstaje każdy fakt (do punktacji). Dom użytkownika: `HOME_COUNTRY = 'PL'`.

### `data/rules/*.yaml` – pułapki kierunku (27 reguł)

```yaml
- id: at-vignette
  advice: false # true = porada bez faktów, może nie mieć źródeł
  when: { all: [{ field: travel.mode, eq: car }, { fact: countries, includes: AT }] }
  checklist:
    title: Austriacka winieta cyfrowa # może mieć {fakt}, np. 'Waluta na miejscu: {dest_currency}'
    note: Kupiona online działa dopiero po 18 dniach. Na stacji działa od razu.
  sources:
    - { title: ASFINAG – winieta cyfrowa, url: "https://www.asfinag.at/en/toll/vignette/" }
```

Zestaw: winiety AT, CH, CZ, SK, SI, HU; Brenner A13; bramki IT, FR, HR; opony zimowe AT, IT, FR (Loi Montagne); łańcuchy; ZTL we Włoszech; OC na stoku (IT); EKUZ; ETA (UK), ESTA (USA), wymagania wjazdowe poza UE; dokumenty dzieci; wtyczki G oraz A/B; waluta; dieta w noclegu; karta dietetyczna; zmiany kierowców; wynajem auta. Źródła sprawdza `node scripts/check-links.ts`.

### `data/inference.yaml` – wnioskowanie z inspiracji

Słowa kluczowe dla tematów (`food`, `beach`, `ski`, `nature`). Gdy temat pojawia się w ≥ `min_share` (60%) opisów i jest ich ≥ `min_count` (3), `inspirationSignals()` zwraca pytanie potwierdzające („8 z 10 filmików jest o jedzeniu. Jedzenie ma być priorytetem?”) z proponowaną wartością pola.

## Silnik

### Zapis odpowiedzi – `applyAnswers(brief, answers, { now, source })`

- Każda odpowiedź walidowana schematem pola; błędy wracają ze ścieżką `answers[i].value.…` i przykładem, poprawne odpowiedzi zapisują się mimo błędów w innych.
- `status`: `confirmed` (użytkownik powiedział) lub `inferred` (model wywnioskował). `dont_know: true` → wartość `default` pytania jako `assumed`, a bez domyślnej pole zostaje w `skipped`.
- Daty z samym miesiącem → `assumed` + `needs_confirmation` (wrócą jako pytanie przed `ready`).
- `settle()` uruchamia `derivations` i domyślne wartości pytań z `assume: true` aż do ustalenia (nie nadpisuje tego, co powiedział użytkownik).

### Pola wymagane i etapy

Wymagane = pytania `required` z aktywnymi warunkami ∪ `requires` aktywnych modułów. Etapy:

| Etap        | Warunek                                                                     |
| ----------- | --------------------------------------------------------------------------- |
| `draft`     | brak któregoś z: `destination`, `dates`, `party`                            |
| `core_done` | rdzeń jest, brak `trip_types`                                               |
| `details`   | jest typ wyjazdu, ale wymagane pole jest `unknown` lub `needs_confirmation` |
| `ready`     | żadne wymagane pole nie jest otwarte                                        |
| `generated` | zapisano plan (ustawia serwer, etap już nie wraca)                          |

Kompletność = średnia ważona po polach wymaganych: `confirmed` 1, `inferred` 0,8, `assumed` 0,5, `unknown` 0.

### Wybór pytań – `nextQuestions(brief)` (onboarding §12)

1. Kandydaci: aktywne pytania z otwartym polem wymaganym („potrzebne”) i pytania opcjonalne (bez `assume`).
2. Wynik pytania: `blokuje_etap × 3 + zależności + ease + waga grupy`. Zależności pola = moduły wymagające pola + reguły i pytania, których warunki czytają pole (także pośrednio przez fakty).
3. Runda = temat (grupa) z najwyższym wynikiem, do 4 pytań; dochodzą potwierdzenia (np. dokładne daty), a wolne miejsca wypełniają pytania opcjonalne z tego samego tematu.
4. Wynik: `stage`, `completeness`, `questions[]` (z `options`, `default`, `current`, `asked_before`) i instrukcja dla modelu. Przy `ready` – brak pytań i polecenie pokazania briefu.

`recordAsked()` zapamiętuje rundy: pytanie z wartością domyślną, które pojawia się trzeci raz (dwa razy pominięte), przyjmuje ją jako `assumed`. Pytania bez wartości domyślnej wracają, a tekst prosi model o wyjaśnienie, po co są potrzebne.

### Sekwencja Kronplatz (test `scenarios.test.ts`)

`start_trip` („narty w Dolomitach w lutym, 4 osoby”) → R2, R4, R5 → R4a, R4b (kraje tranzytowe i kierowcy, bo auto za granicę) → T-SKI-1…4 → R3a, O1 → `ready`, 89%, moduły `checklist, food, info_cards, phrases, route, sources`, pułapki m.in. winieta AT, Brenner, OC na stoku, opony, łańcuchy.

### Teksty dla hostów bez widgetów (`text.ts`)

`questionsText()` – numerowane pytania z opcjami w nawiasach, polami i formatami; `briefText()` – „pole: wartość (status)” plus pułapki; `formatValue()` formatuje wartości po polsku (zakres dat, liczba mnoga, nazwy krajów, etykiety opcji).

## Rozszerzanie

- **Nowe pytanie:** wpis w `questions.yaml` (id zgodny z konwencją, pole istniejące w `FIELD_SCHEMAS`) + scenariusz w `scenarios.test.ts`.
- **Nowe pole:** schemat w `packages/schema/src/brief.ts`, etykieta w `questions.yaml` (`fields`), pytanie.
- **Nowa reguła:** wpis w `data/rules/*.yaml` ze źródłem (lub `advice: true`), test w `scenarios.test.ts`, `node scripts/check-links.ts`.

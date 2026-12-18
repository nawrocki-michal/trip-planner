# 07 · Widgety MCP Apps (`apps/widgets`)

Widgety pokazują wyniki narzędzi jako klikalny interfejs w Claude (MCP Apps działa też w ChatGPT). Każde narzędzie nadal zwraca tekst, więc host bez widgetów nic nie traci.

## Lista

| Widget          | Narzędzia                                          | Co robi                                                                                                              |
| --------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `questions`     | `start_trip`, `get_next_questions`, `update_brief` | formularz rundy pytań; kontrolki dobierane po schemacie pola; zapis przez `update_brief`, potem wiadomość do rozmowy |
| `brief_card`    | `show_brief`                                       | pola ze statusem (kropka), kompletność, pułapki, zakładki; „Zmień” i „Generuj plan” wysyłają wiadomość               |
| `plan_preview`  | `save_itinerary`, `update_day`                     | prawdziwa aplikacja podróży (renderer) ze złożonego dokumentu                                                        |
| `app_preview`   | `preview_app`                                      | jak wyżej + raport jakości, „Opublikuj”, „Otwórz w przeglądarce”                                                     |
| `places_review` | `propose_places`                                   | mapa i lista z ✓/✗ (pewność < 60% domyślnie odznaczona), „Zapisz wybór” → `confirm_places`                           |
| `places_map`    | `list_places`                                      | mapa i lista z „Prowadź”                                                                                             |

## Formularz pytań (`form.ts`)

Kontrolka zależy od pola i schematu JSON z `formats`:

- `dates` – zakres dat albo miesiąc i długość; `party` – dorośli i wiek dzieci; `stays` – status i miejsca;
- `per_person` – wiersz na osobę (liczba osób z `party`) z wyborem opcji; dieta zapisuje się pod kluczem `diet`;
- enum / tablica enumów – przyciski opcji (pojedynczy lub wielokrotny wybór); `boolean` – tak/nie; liczby – pole liczbowe; tablice tekstów – pole wielowierszowe;
- pola opisowe (`destination`, `road.route`, `event.details`, `nature.fitness`, `beach.split`, `bookings`) idą do rozmowy jako tekst, bo model musi je zinterpretować (np. dopisać kody krajów);
- „Nie wiem / zaproponuj” → `dont_know` dla wszystkich pól pytania.

Po zapisie widget renderuje kolejne pytania z wyniku `update_brief` i wysyła do rozmowy wiadomość, że odpowiedzi są zapisane.

## Technika

- Klient `App` z `@modelcontextprotocol/ext-apps`; `ontoolinput`, `ontoolresult` i `onhostcontextchanged` są ustawiane **przed** `connect()`. Motyw hosta (jasny/ciemny) → `data-theme`; `setupSizeChangedNotifications()` dopasowuje wysokość.
- Wygląd: `@trip-planner/theme` (te same tokeny i komponenty co aplikacja) + `widget.css`; nagłówki Barlow Condensed (latin + latin-ext wbudowane), treść czcionką systemową.
- Budowanie: `node build.ts` – po jednym przebiegu Vite na widget z `vite-plugin-singlefile` (wszystko w jednym HTML, host nie ładuje naszych zasobów). Podglądy (`plan_preview`, `app_preview`) mają MapLibre podmieniony na zaślepkę (`no-map.ts`), więc ważą ok. 370 kB; widgety miejsc mają MapLibre z workerem jako blob URL (ok. 1,5 MB).
- Bezpieczeństwo: DOM wyłącznie przez `@trip-planner/dom`; CSP zasobu deklaruje serwer (`widgets.ts`).

## Testy

- `test/form.test.ts` (happy-dom) – odpowiedzi z kontrolek, „nie wiem”, pola tekstowe do rozmowy, brak interpretacji HTML.
- `test/e2e/widgets.spec.ts` (Playwright) – prawdziwy serwer MCP generuje wyniki narzędzi, a minimalny host MCP Apps (`test/host`, `AppBridge` + `PostMessageTransport`) wyświetla zbudowane widgety; sprawdza wywołania narzędzi i wiadomości wysyłane z widgetów.

## Do sprawdzenia w prawdziwym Claude

Czy host pozwala na worker z blob URL (mapa w `places_review`/`places_map`) i na ramkę z `APP_ORIGIN`. Jeśli nie – mapa w widgetach się nie wyświetli, ale lista i zapis działają.

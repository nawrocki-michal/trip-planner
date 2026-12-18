# Architektura

## Przegląd

```
┌──────────────── Claude (web, desktop, mobile) ─────────────────┐
│  model hosta: rozmowa, rozumowanie, research w sieci, pisanie   │
│        │ narzędzia MCP              ▲ widgety (MCP Apps)        │
└────────┼────────────────────────────┼───────────────────────────┘
         ▼                            │
┌──────────────────────── mcp-server ─────────────────────────────┐
│ OAuth · brief + silnik onboardingu · reguły pułapek ·            │
│ ingest inspiracji · geokodowanie · kontekst planowania ·        │
│ walidacja danych (Zod) · publikacja                              │
└────────┬───────────────────────────────┬────────────────────────┘
         ▼                               ▼
   Postgres + storage              worker ingestu
   (briefy, podróże,               (oEmbed, transkrypcja,
    wersje, miejsca)                OCR klatek – później)
         │
         ▼ trip.json (wersjonowany)
┌──────────────────────── renderer ───────────────────────────────┐
│ aplikacja podróży /t/{slug}: PWA, offline, OG preview,           │
│ moduły, motywy, stan lokalny (localStorage)                      │
└──────────────────────────────────────────────────────────────────┘
```

**Podział pracy.** Model hosta robi to, w czym jest dobry, i za co nie płacimy: rozmowa, rozumowanie, research, pisanie treści. Serwer robi to, czego model nie zrobi albo zrobi niepowtarzalnie: prowadzi onboarding, trzyma stan, pobiera dane z TikToka, geokoduje, liczy odległości, waliduje dane, publikuje aplikację.

**Model nigdy nie pisze HTML.** Wypełnia ustrukturyzowane dane (`TripDocument`), które serwer waliduje, a renderer zamienia w aplikację.

---

## Model danych (szkic, źródło prawdy: `packages/schema`)

```ts
Brief {
  id, trip_id, stage: 'draft'|'core_done'|'details'|'ready'|'generated'
  fields: Record<FieldId, { value, status: 'unknown'|'assumed'|'inferred'|'confirmed', source? }>
  // FieldId: destination, dates, party, travel, stays, trip_types, constraints.*, style.*, budget, ...
}

TripDocument {                         // to renderuje aplikacja
  version: 1
  meta: { title, subtitle, dates, party_label, locale, origin }
  theme: { scene: 'mountains'|'sea'|'city'|'desert'|'tropics'|'countryside',
           palette: {...tokeny...}, params: { peak_label?, skyline? } }
  places: Place[]
  days: Day[]
  modules: Module[]                    // kolejność = kolejność zakładek
  sources: Source[]
}

Place { id, name, lat, lng, category, address?, opening_hours?, provider_ids,
        inspirations: { url, platform, author, thumbnail_url }[] }

Day { date, label, area, title, lead, warn?, fixed?: Item[], after?: { title, items: Item[] },
      variants: Variant[] }            // 1–3, klucze A/B/C

Variant { key, name, sub, lead, elevation?: ElevationRef, items: Item[] }

Item { time?, text: RichText, place_id?, chips?: Chip[] }

RichText = string                       // ograniczony markdown: **pogrubienie**, linki; nic więcej
Chip { label, kind: 'blue'|'red'|'black'|'info'|'ok' }

Module = Checklist | Phrases | Food | InfoCards | Route | Places | Tickets | Sources
```

Pełny przykład: `fixtures/kronplatz-2027.trip.json` (do zbudowania w Fazie 1 z `docs/poc/kronplatz-2027.html`).

### Rejestr modułów

Każdy moduł deklaruje w jednym miejscu:

```ts
defineModule({
  id: 'food',
  activeWhen: (brief) => brief.constraints.diet.length > 0 || brief.trip_types.includes('food'),
  requires: ['constraints.diet', 'destination'], // zasila get_next_questions
  contentSchema: FoodModuleSchema, // walidacja save_module
  component: FoodTab, // renderer
  tab: { label: 'Jedzenie', icon: 'utensils' },
});
```

Nowy moduł = nowe pytania w onboardingu + nowa zakładka, bez zmian w silniku.

---

## Narzędzia MCP

Każde narzędzie zwraca tekst (fallback dla hostów bez MCP Apps). Kolumna „Widget” oznacza, że wynik ma też UI.

### Onboarding

| Narzędzie            | Wejście                                 | Wynik                                                      | Widget       |
| -------------------- | --------------------------------------- | ---------------------------------------------------------- | ------------ |
| `start_trip`         | `description` (wolny tekst użytkownika) | `trip_id`, wyciągnięte pola, pierwsze pytania              | `questions`  |
| `get_next_questions` | `trip_id`                               | `stage`, `completeness`, do 4 pytań, instrukcja dla modelu | `questions`  |
| `update_brief`       | `trip_id`, `answers: {field_id: value}` | zaktualizowany brief, następne pytania                     | `questions`  |
| `show_brief`         | `trip_id`                               | brief z kompletnością i statusami                          | `brief_card` |

### Inspiracje i miejsca

| Narzędzie         | Wejście                                                    | Wynik                                                                                       | Widget          |
| ----------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------- |
| `add_inspiration` | `trip_id`, `url` lub `text`                                | `inspiration_id`, opis (caption), autor, miniatura, (później) transkrypcja i tekst z ekranu | –               |
| `propose_places`  | `trip_id`, `inspiration_id?`, `candidates: {name, hint}[]` | kandydaci po geokodowaniu, z pewnością dopasowania                                          | `places_review` |
| `confirm_places`  | `trip_id`, `place_ids[]`, `rejected[]`                     | lista miejsc w podróży                                                                      | –               |
| `list_places`     | `trip_id`                                                  | miejsca z koordynatami                                                                      | `places_map`    |

Ekstrakcję nazw miejsc z opisu i transkrypcji robi **model hosta** (dostaje tekst z `add_inspiration`), a serwer tylko geokoduje kandydatów. Nie płacimy za LLM po stronie serwera.

### Planowanie

| Narzędzie              | Wejście                           | Wynik                                                                                                                                                                | Widget         |
| ---------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `get_planning_context` | `trip_id`                         | brief, potwierdzone miejsca (koordynaty, godziny), klastry miejsc wokół baz, przybliżone czasy przejazdów, wyniki reguł pułapek, aktywne moduły ze schematami treści | –              |
| `save_itinerary`       | `trip_id`, `days: Day[]`          | wynik walidacji (błędy wskazują pole)                                                                                                                                | `plan_preview` |
| `update_day`           | `trip_id`, `date`, `day: Day`     | wynik walidacji                                                                                                                                                      | `plan_preview` |
| `save_module`          | `trip_id`, `module_id`, `content` | wynik walidacji                                                                                                                                                      | –              |

Klastry i czasy przejazdów liczy serwer deterministycznie. Model układa z nich dni i pisze treść.

### Publikacja

| Narzędzie     | Wejście   | Wynik                                                                             | Widget        |
| ------------- | --------- | --------------------------------------------------------------------------------- | ------------- |
| `preview_app` | `trip_id` | podgląd aplikacji                                                                 | `app_preview` |
| `publish_app` | `trip_id` | `url` (stały dla podróży; kolejne publikacje = nowa wersja pod tym samym adresem) | –             |
| `list_trips`  | –         | podróże użytkownika                                                               | –             |

---

## Ingest inspiracji

1. **oEmbed** (`https://www.tiktok.com/oembed?url=…`, bez klucza API): od grudnia 2026 zwraca tylko odtwarzacz (bez `title`, autora i miniatury), a dla skróconych linków błąd 400. Serwer nadal bierze z niego to, co przyjdzie.
2. **Z adresu:** skrócony link (`vm.`/`vt.tiktok.com`, `tiktok.com/t/…`) rozwijany jednym zapytaniem bez podążania za przekierowaniem (cel tylko na `tiktok.com`); autor z `/@autor/video/…`.
3. **Opis od użytkownika:** model prosi o link i opis (lub miejsca z filmu) w jednym kroku; opis wklejony później trafia do tej samej inspiracji (`add_inspiration` z `inspiration_id` + `text`), więc miejsca zachowują link do filmu. Miniatur nie ma – aplikacja pokazuje zaślepkę z literą.
4. **Głęboka ekstrakcja (później, za flagą, po analizie prawnej regulaminów platform):** transkrypcja audio, OCR z klatek (napisy na ekranie). Uruchamiana w workerze, wynik dopisywany do inspiracji.
5. Model hosta wyciąga kandydatów → `propose_places` → geokodowanie (Google Places dla jakości, Nominatim/OSM jako tańsza alternatywa; cache wyników) → widget z akceptacją.
6. Każde miejsce pamięta, z którego filmiku pochodzi; aplikacja pokazuje miniaturę i link „zobacz, skąd to masz”.

Instagram: ten sam przepływ, osobny adapter (Faza „Później”).

---

## Renderer (aplikacja podróży)

- Jedna aplikacja (SPA) pod `/{app}/t/{slug}`, pobiera `trip.json` danej podróży. Zmiany w podróży nie wymagają przebudowy.
- **Wzorzec wizualny:** `docs/poc/kronplatz-2027.html`. Fixture Kronplatz musi wyglądać jak PoC (test regresji wizualnej).
- **Bezpieczeństwo:** treść pochodzi od modelu, więc jest niezaufana. Żadnego `innerHTML` z danymi. `RichText` parsowany do ograniczonego zbioru elementów, linki tylko `https:`. (PoC miał `esc = s => s` – nie przenosimy tego.)
- **Stan lokalny:** wybrany dzień, wybrane warianty, odhaczona lista. `localStorage` z `try/catch`, klucze z prefiksem `slug`.
- **PWA:** manifest per podróż (nazwa, ikona z motywu), service worker cache’ujący `trip.json` i zasoby. Mapy offline – później.
- **Podgląd linku:** funkcja brzegowa wstrzykuje Open Graph (tytuł, daty, obrazek) do HTML dla `/t/{slug}`; obrazek OG generowany z motywu i tytułu.
- **Pętla viralowa:** stopka „Zrobione w TripApp” zawsze; po dacie końca odliczanie zmienia się w CTA „Zaplanuj kolejną podróż”.
- **Motywy:** biblioteka scen nagłówka (canvas/SVG) parametryzowanych paletą i etykietami. Model wybiera scenę i parametry, nie pisze kodu.
- Dostępność i ruch: `prefers-reduced-motion`, tryb ciemny, safe-area, szerokość telefonu jako główny cel.

---

## Uwierzytelnianie (Claude)

Wymagania Claude dla zdalnych serwerów MCP (zweryfikowane w dokumentacji Claude, październik 2026):

- Transport: Streamable HTTP.
- OAuth z **DCR** albo **CIMD** (CIMD tylko, gdy metadane serwera autoryzacji zawierają `client_id_metadata_document_supported: true` i `none` w `token_endpoint_auth_methods_supported`). Przy dużym ruchu CIMD jest lepszy niż DCR (DCR rejestruje nowego klienta przy każdym połączeniu).
- PKCE S256, z `code_challenge_methods_supported: ["S256"]` w metadanych.
- Niezalogowane żądanie → `401` z `WWW-Authenticate: Bearer resource_metadata="…"`. Pole `resource` w metadanych = dokładny URL serwera MCP. Claude używa tylko pierwszego wpisu `authorization_servers`.
- Redirect URI: `https://claude.ai/api/mcp/auth_callback` oraz loopback na dowolnym porcie dla Claude Code (`http://localhost/callback`, `http://127.0.0.1/callback`).
- `/token` przyjmuje `application/x-www-form-urlencoded`; `/register` – JSON. Rotacja refresh tokenów, błąd `invalid_grant` dla nieważnych.
- Odpowiedzi endpointów OAuth < 10 s (refresh < 30 s).
- Ruch od Anthropic z `160.79.104.0/21` (ważne przy WAF).
- Rozważyć **lazy authentication**: onboarding i podgląd bez logowania, logowanie dopiero przy zapisie lub publikacji.

Dostawca OAuth do wyboru w Fazie 0 (warunek: DCR lub CIMD, PKCE S256, rotacja refresh tokenów).

## Platformy

- **Claude:** własny konektor może dodać każdy użytkownik (Free: limit jednego konektora). MVP celuje tutaj.
- **ChatGPT:** na planach Free/Plus/Pro nie można dodać własnego serwera MCP, tylko aplikacje z katalogu (stan na wrzesień 2026, do ponownej weryfikacji przed fazą ChatGPT). Wsparcie ChatGPT = zgłoszenie aplikacji do katalogu (weryfikacja organizacji, projekt bez rezydencji danych w UE).
- MCP Apps (`@modelcontextprotocol/ext-apps`) działa w Claude i ChatGPT, więc widgety piszemy raz.

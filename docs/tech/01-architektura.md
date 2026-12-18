# 01 · Architektura

## Komponenty

```
 Claude (web / desktop / mobile)
   │  MCP: Streamable HTTP + OAuth            ▲ widgety MCP Apps (iframe, jeden plik HTML)
   ▼                                          │
 apps/mcp-server  (Node 24+, Express, MCP SDK v2, bezstanowy)
   ├─ narzędzia: onboarding · inspiracje/miejsca · planowanie · publikacja
   ├─ packages/onboarding  (pytania, pułapki, wnioskowanie – dane YAML)
   ├─ packages/schema      (Zod – źródło prawdy typów)
   ├─ packages/publish     (publikacja wersji, obrazki OG)
   ├─ Postgres (Supabase)  (użytkownicy, podróże: brief + szkic, miejsca, wersje, zdarzenia)
   └─ Storage (Supabase)   trips/{slug}/trip.json · meta.json · og.png · icon-*.png · media/{id}.jpg
                                     │ (publiczny bucket, tylko aktualna wersja)
                                     ▼
 apps/renderer  (Cloudflare Pages)
   ├─ statyczne: trip.html (powłoka aplikacji), index.html (landing), regulamin, prywatność, sw.js
   └─ functions/ (brzeg): /t/{slug}[/plik] · /m/{id}.jpg · /api/e  → packages/publish/edge.ts
```

## Zasady, które kształtują kod

1. **Model pisze treść, serwer pilnuje danych.** Model wypełnia `TripDocument` przez narzędzia; serwer waliduje (Zod), składa zakładki, dokłada pułapki i źródła, generuje obrazki. Model nigdy nie pisze HTML.
2. **Serwer prowadzi onboarding.** Kolejne pytania wyznacza `nextQuestions()` z danych YAML; opisy narzędzi zabraniają modelowi dodawania własnych pytań.
3. **Każde narzędzie zwraca tekst** (hosty bez MCP Apps) i, gdzie to ma sens, `structuredContent` dla widgetu.
4. **Treść z modelu jest niezaufana.** Renderer i widgety budują DOM wyłącznie przez `@trip-planner/dom` (bez `innerHTML`); RichText to `**pogrubienie**` i linki `https:`.
5. **Jeden renderer dla wszystkich podróży.** Moduły (zakładki) wynikają z briefu przez rejestr modułów, nie z szablonów.

## Pakiety i zależności

```
schema ◄── i18n
  ▲  ▲ ▲
  │  │ └── theme ◄── dom
  │  └──── onboarding
  └─────── publish (+ i18n, theme)
apps: renderer (schema, i18n, theme, dom, publish[dev])
      mcp-server (schema, onboarding, publish, i18n)
      widgets (dom, theme, i18n, schema, renderer)
```

Pakiety wewnętrzne nie mają kroku build: eksportują `src/*.ts`. Node uruchamia TypeScript przez type stripping (dlatego tylko składnia „erasable”: bez `enum`, bez parameter properties), a Vite i Vitest bundlują same.

| Pakiet / aplikacja    | Rola               | Najważniejsze pliki                                                                             |
| --------------------- | ------------------ | ----------------------------------------------------------------------------------------------- |
| `packages/schema`     | typy i walidacja   | `trip.ts`, `modules.ts`, `brief.ts`, `registry.ts`, `errors.ts`, `richtext*.ts`, `countries.ts` |
| `packages/onboarding` | logika onboardingu | `engine.ts`, `brief.ts`, `rules.ts`, `facts.ts`, `inference.ts`, `data/*.yaml`                  |
| `packages/publish`    | publikacja i brzeg | `publish.ts`, `edge.ts`, `head.ts`, `og.ts`, `analytics.ts`, `blob.ts`, `node.ts`               |
| `packages/theme`      | wygląd             | `src/index.ts` (palety, sceny, CSS zmiennych), `styles.css` (komponenty)                        |
| `packages/dom`        | bezpieczny DOM     | `dom.ts` (`h`, `s`, `replace`), `richtext.ts` (`rich`)                                          |
| `packages/i18n`       | teksty             | `locales/pl.ts`, `t()`, daty i liczba mnoga                                                     |
| `apps/renderer`       | aplikacja podróży  | `src/app.ts`, `src/modules/*`, `src/scenes/*`, `public/sw.js`, `functions/`                     |
| `apps/mcp-server`     | serwer MCP         | `src/app.ts`, `src/tools/*`, `src/assemble.ts`, `src/store/*`, `migrations/`                    |
| `apps/widgets`        | widgety            | `src/*.ts` (po jednym na widget), `build.ts`                                                    |

## Przepływ „od rozmowy do linku”

1. `start_trip` – tworzy podróż i brief z tym, co użytkownik powiedział (model wyciąga pola).
2. Pętla `update_brief` → serwer zwraca do 4 pytań z jednego tematu → aż etap `ready`.
3. `add_inspiration` → `propose_places` → `confirm_places` (opcjonalnie, TikToki).
4. `show_brief` → użytkownik akceptuje → `get_planning_context` (dni, klastry miejsc, pułapki, schematy).
5. Model robi research w sieci, potem `save_itinerary` i `save_module` dla aktywnych modułów.
6. `preview_app` (link podglądu + raport jakości) → `publish_app` (stały link, obrazek OG, wersja).
7. Odbiorcy otwierają `/t/{slug}`: brzeg wstawia meta OG i dane, aplikacja działa offline po pierwszej wizycie.

## Najważniejsze decyzje techniczne

Pełna lista z uzasadnieniami: sekcja „Decyzje” w `CLAUDE.md`. W skrócie: MCP SDK v2 (wymagany przez `ext-apps` 2.x), OAuth przez WorkOS AuthKit (serwer tylko weryfikuje JWT), Fly.io + Supabase (UE) + Cloudflare Pages, renderer bez frameworka, palety jako presety, obrazki OG przy publikacji, analityka bez ciasteczek, MapLibre + OpenFreeMap.

# 02 · Model danych (`packages/schema`)

Zod 4 jest jedynym źródłem prawdy. Schematy wejść narzędzi MCP i formaty pól pokazywane modelowi powstają z tych samych schematów (`z.toJSONSchema`).

## `TripDocument` (to renderuje aplikacja)

```ts
{
  version: 1,
  meta: { title ≤32, subtitle ≤80, dates: { start, end }, locale: 'pl-PL', timezone?, origin?, party_label?, updated_at? },
  theme: { scene: 'mountains'|'sea'|'city'|'desert'|'tropics'|'countryside', palette: 'rose'|'ocean'|'forest'|'sunset'|'slate',
           params: { peak_label?, gondola?, snow?, skyline?: 'old_town'|'modern'|'hills', boats? } },
  places: Place[],          // potwierdzone miejsca (mapa, place_id w planie)
  days: Day[],              // 1–60, w kolejności, w terminie podróży
  modules: Module[],        // treść zakładek
  tabs: Tab[],              // ≤4 (+ wbudowana zakładka Plan)
  sources: Source[],        // { id, title, url https, accessed? }
}
```

- **Day**: `date`, `kind` (`travel` | `base` | `move`), `area`, `title`, `lead`, `warn?`, `elevation?`, `fixed?` (stałe punkty), `variants` (1–3, klucze `A`, `B`, `C` po kolei), `after?` (wspólne zakończenie dnia).
- **Variant**: `key`, `name ≤24`, `sub ≤24`, `lead`, `elevation?` (`null` ukrywa profil dnia), `items` (1–14).
- **Item**: `time?` (≤8 znaków, dowolny tekst: „8:30”, „rano”, „<10:00”), `text` (RichText), `place_id?`, `chips?` (≤4, `blue|red|black|info|ok`), `source_ids?`.
- **Elevation**: `drop_m`, `title`, `from`, `to`, `up_to?` („do 1302 m”), `direction` (`down` | `up`).
- **Place**: `id`, `name`, `lat`, `lng`, `category`, `address?`, `opening_hours?`, `note?`, `provider_ids`, `inspirations[]` (`url`, `platform`, `author?`, `thumbnail_url?`).

Limity długości tekstów chronią układ na telefonie; model dostaje je jako część schematu.

### Kontrole krzyżowe (`checkTripReferences`)

Daty dni w terminie i rosnąco; klucze wariantów `A,B,C` po kolei; każde `place_id` i `source_ids` istnieje; brak duplikatów id (miejsca, źródła, moduły, zakładki, punkty listy); każda zakładka wskazuje istniejące moduły, a gdy są zakładki – każdy moduł jest w dokładnie jednej; moduł `sources` wymaga źródeł, `places` – miejsc.

## Moduły

| Typ          | Treść                                                                                                                                                   | Domyślna zakładka                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `checklist`  | `items[{ id, title, note?, rule_id?, source_ids? }]`                                                                                                    | Lista                                                   |
| `food`       | `venues{ title?, items[{ name, url?, meta?, note?, place_id? }] }`, `safe?`, `avoid?`                                                                   | Jedzenie                                                |
| `phrases`    | `items[{ text, translation, lang }]`                                                                                                                    | Zwroty (lub Jedzenie, gdy jest `food`)                  |
| `info_cards` | `cards[{ title?, stats?[{value,label}], body?[], bullets?[], warn? }]`                                                                                  | Info                                                    |
| `route`      | `legs[{ title?, waypoints[], summary?, notes?[] }]`                                                                                                     | Info                                                    |
| `tickets`    | `items[{ id, title, status: to_book                                                                                                                     | booked, date?, time?, book_by?, url?, price?, note? }]` | Bilety |
| `offers`     | `budget?{ estimate, limit?, note? }`, `sections[{ kind: stay \| flight \| activity, title?, items[{ name, price?, area?, url?, note?, source_ids }] }]` | Propozycje                                              |
| `sources`    | bez treści – lista z `sources[]`                                                                                                                        | Info                                                    |
| `places`     | bez treści – mapa z `places[]`                                                                                                                          | Mapa                                                    |

### Rejestr modułów (`registry.ts`)

`defineModule({ id, activeWhen(brief), requires: FieldId[], contentSchema, tab, order, guidance })`:

- `activeWhen` – kiedy brief włącza moduł (np. dieta → `food` i `phrases`; auto lub road trip → `route`; język kraju spoza `party.languages` → `phrases`).
- `requires` – pola briefu potrzebne modułowi; stają się pytaniami wymaganymi, gdy moduł jest aktywny.
- `guidance` – krótka instrukcja dla modelu w `get_planning_context`.
- Komponent renderera jest w `apps/renderer/src/modules/index.ts` (`COMPONENTS: { [K in ModuleType]: … }` – kompilator wymaga komponentu dla każdego typu).

`defaultTabLayout(modules)` składa zakładki; serwer ogranicza je do 4, nadmiar przenosi do ostatniej (Info). Teksty zakładki model może nadpisać przy `save_module` (`tab: { eyebrow, title, lead, label }`).

## Motywy (`packages/theme`)

Palety to nazwane presety z tokenami jasnymi i ciemnymi (test kontrastu WCAG w `theme.test.ts`). Sceny mają własne tokeny (`--sky-top`, `--far`, `--sea-top`, `--bld-near`…). `SCENE_FALLBACK` mapuje sceny bez rysunku (`desert`, `tropics`, `countryside`) na zaimplementowane. `themeCss()` daje CSS z kontraktem: preferencja systemu, chyba że `data-theme` wymusza tryb.

## RichText

`**pogrubienie**` (może zawierać link) i `[etykieta](https://…)` (URL może mieć nawiasy jednego poziomu). Parser (`richtext-parse.ts`, bez Zod) zwraca AST `text | strong | link`; link tylko `https:` bez danych logowania w URL, inaczej zostaje tekstem. Schemat `RichText` odrzuca też HTML (`<tag`), żeby model dostał czytelny błąd.

## `Brief` (onboarding)

```ts
{ id, trip_id, stage: 'draft'|'core_done'|'details'|'ready'|'generated', locale, description,
  fields: Record<FieldId, { value, status: 'unknown'|'assumed'|'inferred'|'confirmed', source?, needs_confirmation?, updated_at }>,
  asked: string[],          // id zadanych pytań, po kolei
  accepted_at?,             // „Generuj plan” – akceptacja założeń
  created_at, updated_at }
```

`FIELD_SCHEMAS` (`brief.ts`) definiuje ~55 pól i kształt ich wartości: rdzeń (`destination` z kodami krajów ISO, `dates` dokładne albo `month`, `party`, `travel.*`, `stays`, `trip_types`), gałęzie (`ski.*`, `city.*`, `beach.*`, `road.*`, `nature.*`, `food.*`, `event.*`, `kids.*`), ograniczenia (`constraints.*`, `budget`, `party.languages`), styl (`style.*`) i to, co użytkownik ma (`bookings`, `inspirations`, `must_see`, `must_avoid`). Pola „per osoba” to tablice `{ who?, value }` (dieta: `{ who?, diet, note? }`).

## Błędy walidacji dla modelu (`errors.ts`)

`validate(schema, input)` zwraca `{ ok, data }` albo listę problemów `{ path, message, example? }` i tekst jedna linia na problem:

```
- days[1].variants[0].items[0].chips[0].kind: Nieprawidłowa opcja… Przykład: jedna z: blue, red, black, info, ok
- answers[0].value.start: Nieprawidłowa data ISO. Przykład: "2027-02-14"
```

Komunikaty są po polsku (lokalizacja Zod), przykład pochodzi z `.meta({ examples })` na schemacie albo z listy opcji enum. `exampleAt()` przechodzi po schemacie także przez unie dyskryminowane (moduły).

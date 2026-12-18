# 08 · Baza danych i metryki

Postgres (Supabase w produkcji, lokalnie dowolny). Migracje w `apps/mcp-server/migrations/*.sql` uruchamia serwer przy starcie (`migrate()`, tabela `schema_migrations`, każda migracja w transakcji). Wszystkie tabele mają włączone RLS bez polityk: publiczne API Supabase (anon) nie widzi niczego, serwer łączy się rolą uprzywilejowaną.

## Tabele

| Tabela          | Kolumny                                                                                                                                     | Uwagi                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `users`         | `id` (OAuth `sub`), `email`, `created_at`                                                                                                   |                                                               |
| `trips`         | `id` uuid, `user_id`, `title`, `brief` jsonb, `draft` jsonb, `slug` unique, `published_version`, `published_at`, `created_at`, `updated_at` | brief i szkic dokumentu w JSONB                               |
| `trip_versions` | `trip_id`, `version`, `doc` jsonb, `published_at`                                                                                           | prywatna historia publikacji (003)                            |
| `inspirations`  | `id`, `trip_id`, `url`, `platform`, `author`, `caption`, `thumbnail_url`, `created_at`                                                      |                                                               |
| `places`        | `trip_id`, `id`, `status` (`proposed`/`confirmed`/`rejected`), `data` jsonb, `updated_at`                                                   | `data` = `Place` + `confidence`, `query`, `inspiration_id`    |
| `geocode_cache` | `provider`, `query`, `result` jsonb, `created_at`                                                                                           | ważne 30 dni                                                  |
| `events`        | `trip_slug`, `kind` (`open`/`cta_click`/`install`/`landing`), `placement`, `author`, `visitor`, `day`                                       | analityka aplikacji (002 dodała `landing`)                    |
| `trip_events`   | `trip_id`, `kind` (`started`, `core_done`, `details`, `ready`, `generated`, `published`), `at`                                              | lejek bety (002); każdy etap raz, `published` za każdym razem |

## Metryki bety (`src/metrics.ts`, `pnpm metrics -- --since RRRR-MM-DD`)

| Metryka                                            | Definicja                                                                                                                                                           | Cel z roadmapy |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `trips_started`, `trips_published`, `publish_rate` | podróże ze `started` od daty i ile z nich ma `published`                                                                                                            | ≥ 50%          |
| `median_minutes_to_first_value`                    | mediana `core_done − started`                                                                                                                                       | –              |
| `median_minutes_to_publish`                        | mediana pierwszego `published − started`                                                                                                                            | –              |
| `avg_recipients_per_trip`                          | średnia po opublikowanych podróżach: liczba różnych odbiorców (bez autora) w najbardziej ruchliwym dniu (hashe zmieniają się codziennie, więc to dolne oszacowanie) | ≥ 2            |
| `trips_with_2plus_recipients`                      | odsetek podróży z ≥ 2 odbiorcami                                                                                                                                    | –              |
| `cta_clicks`, `landing_visits_from_trips`          | kliknięcia „Zrobione w Trip Planner” / odliczania i wizyty na landingu z nich                                                                                       | –              |

## Lokalnie

```bash
createdb trip_planner_dev && createdb trip_planner_test
DATABASE_URL=postgres://localhost:5432/trip_planner_dev pnpm --filter @trip-planner/mcp-server dev
TEST_DATABASE_URL=postgres://localhost:5432/trip_planner_test pnpm test   # test czyści schemat public w tej bazie
```

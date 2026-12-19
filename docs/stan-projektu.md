# Stan projektu, otwarte kwestie i kolejne kroki

Aktualizacja: 2026-12-18. Statusy faz i punktów: [`ROADMAP.md`](../ROADMAP.md). Dokumentacja techniczna: [`docs/tech/`](tech/README.md).

## Gdzie jesteśmy

- Kod faz 0–7 jest w publicznym repozytorium `nawrocki-michal/trip-planner` (gałąź `main`, licencja MIT).
- **CI na `main` zielone:** `check` (lint, typecheck, testy z Postgresem, build) ✅ i `visual` (porównanie z PoC, PWA, e2e widgetów) ✅ – naprawione podmianą czcionek PoC na pliki `@fontsource` w teście.
- Testy: 109 Vitest + 1 z Postgresem, 24 Playwright renderera, 6 e2e widgetów.
- **Publiczne demo aplikacji podróży działa:** https://trip-planner-web-5xf.pages.dev (landing + 6 podróży demo). Serwer MCP i OAuth **nie są** hostowane – każdy stawia własny.

## Plan jako dane (18.12)

- Nowe narzędzie `export_plan` i tryb `start_trip({ output: "plan" })` – plan jako zwalidowany JSON dla innego agenta, bez budowania aplikacji. Opis: README → „Use the plan as data”, szczegóły: [`tech/04-serwer-mcp.md`](tech/04-serwer-mcp.md) → „Plan jako dane”, kontrakt: [`plan.schema.json`](plan.schema.json).
- Na test z zewnętrznym agentem (Slack): agent dostaje `assumptions` do potwierdzenia i `next_actions` z `requires_approval`. Ceny są liczbami tylko tam, gdzie model je wpisał – w nowych planach model jest o to proszony, stare plany mają `amount: null`.
- Test 19.12 (3 przejścia, opis w `ROADMAP.md`): po poprawkach agent przechodzi od wiadomości do eksportu i podglądu; model wpisuje liczby przy cenach (2 z 3 lotów). Otwarte: lista `confirm` (7 założeń) wciąż długa dla zespołu na kanale – rozważyć tylko pola ważne dla rezerwacji; publikacja i krok z lotami i budżetem jeszcze nie przetestowane.
- Serwer MCP do testów uruchamiaj przez `start`, nie `dev`: `node --watch` po zmianie pliku zamknął pulę połączeń z bazą i utknął w restarcie, a stary proces dalej przyjmował zapytania (`CONNECTION_ENDED`).

## Publiczne demo (18.12)

- **Supabase:** projekt `trip-planner` (`upuuqteevecqbzwkujtx`, eu-central-1). Schemat z migracji serwera (z wpisami w `schema_migrations`, więc przyszły serwer MCP nie powtórzy migracji), publiczny bucket `trips`, tabela `events` dla statystyk.
- **Cloudflare Pages:** projekt `trip-planner-web` → `https://trip-planner-web-5xf.pages.dev`. Sekrety `ANALYTICS_SECRET` (losowy, 64 znaki) i `SUPABASE_SERVICE_ROLE_KEY` ustawione przez `wrangler pages secret put`. Wdrożenie: patrz [`deploy.md`](deploy.md) → „Publiczne demo”.
- **Podróże demo:** `/t/{kronplatz,lizbona,makarska,malediwy,neapol,tatry}-2027-przyklad`, opublikowane `pnpm publish:demos` z kluczem z `.env` (plik w `.gitignore`).
- Sprawdzone po wdrożeniu: 6 podróży, OG 1200×630, manifest, ikony, 404 dla nieistniejącej podróży, nagłówek CSP na wszystkich stronach, beacon zapisuje zdarzenie (hash 24 znaki, bez IP), mapa OpenFreeMap ładuje się bez naruszeń CSP.
- **Błąd znaleziony przy wdrożeniu i naprawiony:** na Cloudflare Workers `fetch` zapisany w polu klasy i wołany jako `this.fetchImpl()` rzuca „Illegal invocation” – wszystkie strony `/t/` zwracały 500, a statystyki ginęły po cichu (beacon i tak odpowiada 204). Teraz domyślny `fetch` w `packages/publish` to zwykłe wywołanie (`callFetch`), test `workers-fetch.test.ts` odtwarza regułę Workers.
- **Linki do TikToka w demo (18.12):** w fixture'ach Neapolu i Lizbony były zmyślone adresy (`/video/73000000000000000xx`), które otwierały „Video currently unavailable”. Podmienione na prawdziwe, sprawdzone ręcznie filmy (@ginosorbillo – Sorbillo, @yosoyviajera – Pompeje, @ritzarodrigues – Senhora do Monte); test w `packages/schema` odrzuca odtąd linki-placeholdery w fixture'ach.
- W zdarzeniach jest jedno testowe otwarcie Kronplatz z flagą autora (nie liczy się do odbiorców).

### Checklista na telefonie (do zrobienia ręcznie)

1. **6 podróży:** otwórz landing, każdy przykład; przewiń dni, przełącz warianty A/B/C, odhacz coś na liście i odśwież (stan zostaje).
2. **Tryb ciemny:** przełącz telefon na ciemny – landing i podróż zmieniają kolory, tekst czytelny, nagłówek z animacją.
3. **Mapa:** Neapol → zakładka Map – czy mapa sama przybliża się do miejsc w Neapolu (w ukrytym panelu przeglądarki na Macu została na widoku świata – to samo bez CSP, więc nie wina CSP; sprawdzić na telefonie).
4. **Instalacja:** iOS Safari → Udostępnij → „Do ekranu początkowego”; Android Chrome → „Zainstaluj aplikację”. Ikona i nazwa podróży, otwiera się bez paska przeglądarki.
5. **Tryb samolotowy:** po pierwszym otwarciu włącz samolot, uruchom aplikację z ekranu głównego – plan, lista i zakładki działają (mapa pokazuje komunikat offline).
6. **Podgląd linku:** wyślij sobie link Kronplatz w WhatsAppie i Messengerze – obrazek z motywem, tytuł „Kronplatz 2027”, opis z datami. (Messenger cache'uje podglądy; przy problemie: Facebook Sharing Debugger.)
7. **Stopka podróży:** „Made with Trip Planner” prowadzi na landing demo.
8. **Strony prawne:** Terms i Privacy z landingu – bez nawiasów kwadratowych i przykładowych maili.

## W trakcie: test w prawdziwym Claude

Zrobione dziś:
- tunele Cloudflare (szybkie, bez konta) w panelu Terminal:
  - serwer MCP: `https://<tunel>.trycloudflare.com` → `localhost:8787`
  - aplikacje podróży: `https://<tunel>.trycloudflare.com` → `localhost:5173`
- `.env` ustawiony pod OAuth i te adresy (brakują `AUTH_ISSUER`, `AUTH_JWKS_URL`);
- dev serwer renderera przyjmuje domeny `*.trycloudflare.com`.

Szybkie tunele **zmieniają adres po zamknięciu i po uśpieniu Maca** (24.10 wieczorem: proces `cloudflared` działał, ale stary adres zwracał 530, a Claude pokazywał „hostname doesn't resolve or isn't reachable”). Tunele uruchamiamy przez `caffeinate -i cloudflared tunnel --url …` (blokuje uśpienie bezczynności, nie zamknięcie klapy). Po zmianie adresu: uruchom je ponownie i wpisz nowe adresy w `.env` (`MCP_URL`, `ALLOWED_HOSTS`, `APP_ORIGIN`), w WorkOS (Resource Indicator) i w konektorze Claude. Alternatywa bez zmian adresu: nazwany tunel Cloudflare z własną domeną (np. `mcp-dev.trip-planner.example`, po zakupie domeny).

Zrobione (sesja 2, 24.10): konto WorkOS (środowisko Staging), domena AuthKit `<twoja-domena>.authkit.app` wpisana w `.env`, Resource Indicator dla adresu tunelu dodany przez CLI, serwer zwraca przez tunel 401 z `resource_metadata` i poprawne metadane zasobu.

**Pierwsza rozmowa testowa (24.10, przez konektor w Claude Code, bez widgetów):** Dolomity, 13–20.02.2027, 4 osoby, auto z Poznania, celiakia → onboarding w 6 rundach, plan 8 dni z wariantami, moduły jedzenie/zwroty/karty/trasa, podgląd bez ostrzeżeń, publikacja (`/t/dolomity-2027-kjqbzprhmn`). Poprawione po drodze:
- kolejność pytań: gdy brakowało terminu i składu, serwer pytał najpierw o dojazd (suma „zależności” `travel.mode` przebijała premię za blokowanie etapu) – teraz temat blokujący etap zawsze idzie pierwszy;
- nieznane klucze w polach briefu (np. `country_codes` zamiast `countries`) były po cichu wycinane – teraz błąd z listą dozwolonych kluczy (`z.strictObject`);
- `get_planning_context` miał schematy dnia i modułów tylko w tekście; host, który podaje modelowi `structuredContent`, ich nie widział – teraz są w obu;
- serwer deweloperski renderera dawał `og:image` z `http://` za tunelem – teraz bierze `X-Forwarded-Proto`.

**Test w claude.ai (25.10, Malediwy, lipiec, 2 osoby):** onboarding utknął na pytaniu o termin (R2 zadane 5–6 razy), a model dopytywał „kiedy dokładnie”, choć padło „w lipcu”. Przebudowane prowadzenie rozmowy (`docs/flow-rozmowy.md`): sam miesiąc od razu daje założone daty, każdy wynik ma `NASTĘPNY KROK`, wymagane pytania mają wartości domyślne, pytanie bez odpowiedzi nie wraca, błędy mają krok naprawy, wejście „Zaplanuj z Trip Planner: …” i prompt `zaplanuj_podroz`. Przejście na żywo przez konektor: Malediwy od `start_trip` do opublikowanego linku w 11 wywołaniach, bez błędu. Do sprawdzenia w claude.ai: czy prompt konektora pojawia się w menu i jak widget pytań współgra z tekstem modelu.

**Drugi test w claude.ai (25.10, Dominikana):** wpisana w formularzu „Dominikana” nie trafiła do briefu (pola tekstowe szły do czatu), widget po każdej rundzie wkładał wiadomość do pola wpisywania (claude.ai jej nie wysyła sam), model powtarzał pytania tekstem, a host pokazywał starą wersję widgetu. Przebudowa (`docs/flow-rozmowy.md`): start „Zaplanuj w Trip Planner”, cały wywiad w formularzu bez wiadomości, każde pole zapisywane w briefie, kraj z geokodera (na żywo: Dominikana → DO), „Generuj plan” jako jedyna wiadomość, wersjonowane adresy widgetów. Potwierdzone w claude.ai: formularz prowadzi do końca.

**Trzeci test w claude.ai (25.10, Malediwy z formularza):** formularz przeszedł do końca, ale przyciski na końcu („Wygląda dobrze”, „Opublikuj”) tylko wkładały tekst do pola czatu – trzeba było go wysłać. Poprawione: „Opublikuj” publikuje sam w widgecie (link + wiadomość do skopiowania), „Wygląda dobrze” usunięte, przy „Generuj plan” podpowiedź o wysłaniu. Dodane: pytanie o budżet na osobę i zakładka „Propozycje” (noclegi, gdy nie ma hotelu, loty, atrakcje; fixture `malediwy-2027`).

**Czwarty test w claude.ai (17.12):** „Generuj plan” nie wkleił wiadomości do czatu (trzeba było napisać „generuj”), a po wygenerowaniu otwierały się kolejne okna (widgety `plan_preview` i `app_preview`). Przebudowa: jedno okno od formularza do linku (postęp → podgląd → „Opublikuj” w formularzu, `trip_progress`), zapasowa podpowiedź „wyślij «generuj»”, model dostaje kontekst przed wiadomością. Przy okazji: serwer kazał modelowi zapisywać moduł `places` (budowany automatycznie), a formularz pokazywał użytkownikowi komunikaty jakości przeznaczone dla Claude – poprawione. Nowy test e2e przechodzi cały flow w jednym oknie. Nie sprawdzone jeszcze w claude.ai (rozszerzenie Chrome było rozłączone).
**Środowisko:** repo na Biurku z iCloud – po dłuższej przerwie iCloud zdejmuje pliki z dysku (`node_modules`, `.git`), serwer i testy wiszą albo padają z `ECANCELED`. Doraźnie: `find node_modules/.pnpm .git -type f -flags +dataless -print0 | xargs -0 cat > /dev/null`. Docelowo: przenieść projekt poza iCloud.

Otwarte po rozmowie:
- ~~Cały dokument podróży w `structuredContent` przy każdym zapisie~~ – przeniesiony do `_meta.doc` (dostaje go tylko widget); `save_module` zwraca teraz ok. 30 znaków zamiast ok. 17 tys.
- RichText nie zgłasza nieobsługiwanej składni (np. `*kursywa*` wyświetla się z gwiazdkami) – walidacja mogłaby to odrzucać z podpowiedzią.
- Rozmowa w claude.ai: widgety (brief, podgląd planu, mapa) i zachowanie modelu Claude na stronie.

Kolejność:
1. ~~**WorkOS (Ty, tylko w panelu):** Staging → Connect → Configuration: włączyć CIMD i DCR~~ – zrobione; `registration_endpoint` działa (metadane AuthKit są cache'owane kilka minut po zmianie). Opcjonalnie ustawić Resource Indicator jako domyślny. Szczegóły: [`docs/tech/05-autoryzacja.md`](tech/05-autoryzacja.md).
2. ~~Uzupełnić `.env`~~ – zrobione.
3. Uruchomić: `pnpm --filter @trip-planner/widgets build && pnpm --filter @trip-planner/mcp-server dev` oraz `pnpm --filter @trip-planner/renderer dev`.
4. Sprawdzić: `curl -i -X POST <MCP_URL>` → 401 z `resource_metadata`; `<adres>/.well-known/oauth-protected-resource/mcp` → JSON z domeną AuthKit.
5. Claude → Ustawienia → Konektory → Dodaj własny konektor → `<MCP_URL>` → Połącz → logowanie AuthKit.
6. Rozmowa testowa: „Jedziemy na narty w Dolomity w lutym, 4 osoby” → do opublikowanego linku; ocena według [`docs/quality-checklist.md`](quality-checklist.md).

## Opcje testowania

| Poziom                   | Co sprawdza                                          | Wymaga                                | Jak                                                                                                                                                                  |
| ------------------------ | ---------------------------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Testy automatyczne       | logika, bezpieczeństwo, zgodność z PoC, PWA, widgety | nic                                   | `pnpm test`, `pnpm test:visual`, `pnpm --filter @trip-planner/widgets test:e2e` ([09-testy.md](tech/09-testy.md))                                                    |
| Aplikacje w przeglądarce | wygląd i działanie aplikacji podróży                 | nic                                   | `pnpm --filter @trip-planner/renderer dev` → `localhost:5173/t/kronplatz-2027` (też `lizbona-`, `neapol-`, `makarska-`, `tatry-2027`)                                |
| Na telefonie             | instalacja PWA, offline, gesty                       | tunel do `5173`                       | otwórz adres tunelu na telefonie, „Dodaj do ekranu głównego”, tryb samolotowy                                                                                        |
| Serwer MCP bez Claude    | wszystkie narzędzia ręcznie                          | nic                                   | `.env`: `AUTH_MODE=dev`, `DEV_TOKEN=<min. 16 znaków>`, `MCP_URL=http://localhost:8787/mcp` → MCP Inspector / MCPJam z nagłówkiem `Authorization: Bearer <DEV_TOKEN>` |
| Prawdziwy Claude         | zachowanie modelu, logowanie, widgety w hoście       | WorkOS + tunel                        | sekcja wyżej                                                                                                                                                         |
| Podgląd linku            | obrazek i tytuł w WhatsAppie/Messengerze             | publiczny adres (tunel lub wdrożenie) | wyślij link `/t/<slug>` do siebie                                                                                                                                    |
| Rozpoznawanie miejsc     | kryterium Fazy 6 (≥ 70%)                             | 10 prawdziwych TikToków               | `node apps/mcp-server/scripts/eval-places.ts eval/<plik>.json`                                                                                                       |
| Źródła                   | czy linki w danych działają                          | sieć                                  | `node scripts/check-links.ts`                                                                                                                                        |

## Otwarte kwestie

**Wymagają Ciebie (konta, decyzje, ludzie)**
- Konta: WorkOS (jest), Supabase i Cloudflare (są, demo wdrożone), Fly.io (do założenia przy hostowanym serwerze MCP). Opcjonalnie Google Cloud (Places API), jeśli Nominatim okaże się za słaby dla miejsc z TikToka.
- Weryfikacja prawna szablonów regulaminu i polityki prywatności (`docs/legal/`) przed hostowanym serwerem MCP; demo ma własne krótkie strony bez placeholderów.
- Instrukcja konektora na landingu: nazwy menu Claude po polsku („Ustawienia → Konektory → Dodaj własny konektor”) do sprawdzenia na żywo; brakuje wideo i zrzutów ekranu.
- Beta: 20–30 podróży, rozmowy z użytkownikami, test z osobą spoza projektu.

**Techniczne, do sprawdzenia lub decyzji**
- **oEmbed TikToka zwraca dziś tylko odtwarzacz** (18.12): brak opisu, autora i miniatury, także dla prawdziwych filmów, a skrócone linki dają błąd 400. Naprawione w serwerze: autor z adresu, skrócone linki rozwijane (tylko w obrębie `tiktok.com`), model prosi o link z opisem, a opis wklejony później dopina się do tego samego filmu (`inspiration_id`). Zostaje: brak miniatur i brak sprawdzenia, czy film istnieje (oEmbed odpowiada tak samo dla zmyślonego ID). Do sprawdzenia w claude.ai: czy model prosi o opis razem z linkiem.
- ~~**CI `visual` nie przechodzi na Linuksie**~~ – naprawione (PoC w teście dostaje te same pliki czcionek). Pierwotny opis: (run 40110843278): porównanie z PoC zgłasza inny rozmiar strony i 2–3% różnych pikseli; lokalnie na macOS 14/14 przechodzi. Prawdopodobna przyczyna: PoC ładuje Barlow z Google Fonts, aplikacja z `@fontsource` – na Linuksie renderują się inaczej. Plan: w teście podmienić żądania `fonts.googleapis.com` (`page.route`) na te same pliki `@fontsource`, żeby obie strony miały identyczne czcionki; ewentualnie uruchamiać porównanie z PoC na `macos-latest`.
- Widgety w hoście Claude: czy mapa działa (worker z blob URL) i czy ramka z `APP_ORIGIN` jest dozwolona.
- Zgodność `aud` tokenów WorkOS z `MCP_URL` (jeśli nie – `AUTH_AUDIENCE`).
- Dockerfile nie był budowany (brak Dockera lokalnie).
- Limit zapytań beaconu analityki – reguła rate limiting w Cloudflare (na `*.pages.dev` niedostępna; wymaga własnej domeny).
- Usuwanie konta i podróży (RODO) – dziś ręcznie; warto dodać narzędzie lub stronę.
- Fixture Kronplatz: cena wyciągu za koniem „3 €” pochodzi z PoC; według aktualnej strony Alta Badia to 4–5 €. Złoty test musi zgadzać się z PoC – przy prawdziwej podróży zaktualizować.
- Pytania wymagane bez wartości domyślnej (np. środek transportu) wracają przy każdej rundzie, dopóki użytkownik nie odpowie – model dostaje podpowiedź, żeby wyjaśnić, po co są potrzebne.
- **Repozytorium leży na Biurku synchronizowanym z iCloud** – iCloud tworzył kopie konfliktowe „plik 2.ts” (dwie trafiły do commita, usunięte). Zalecenie: przenieść projekt poza iCloud, np. `~/dev/trip-planner`.

## Kolejne kroki (proponowana kolejność)

1. Przejść checklistę na telefonie (wyżej) i nagrać przejście flow do README (miejsce na GIF/Loom jest w komentarzu HTML).
2. Dokończyć test w Claude (WorkOS + tunele) i przejść 5 podróży testowych według checklisty jakości.
3. Poprawić to, co wyjdzie w rozmowach (opisy narzędzi, kolejność pytań, treść planów).
4. Hostowany serwer MCP: Fly.io + WorkOS produkcyjny, własna domena (rate limiting beaconu), instrukcja konektora z powrotem na landingu.
5. Zmierzyć rozpoznawanie miejsc na 10 TikTokach; w razie potrzeby włączyć Google Places.
6. Weryfikacja prawna szablonów, start zamkniętej bety i metryk (`pnpm metrics`).

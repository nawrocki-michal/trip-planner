# Flow rozmowy: „Zaplanuj w Trip Planner” → formularz → link

Cel: zawsze ten sam start, wywiad wyłącznie w formularzu, model odzywa się tylko na początku (jedno zdanie) i od generowania planu. Żaden krok nie kończy się pętlą ani błędem pokazanym użytkownikowi.

## Start

Użytkownik pisze **„Zaplanuj w Trip Planner”** (opcjonalnie z opisem: „Zaplanuj w Trip Planner: Malediwy w lipcu”). Instrukcje serwera i opis `start_trip` każą modelowi wywołać `start_trip` od razu. W hostach z menu promptów to samo robi prompt `zaplanuj_podroz`.

## Wywiad w formularzu (widget `questions`)

Rundy: (1) Dokąd, Kiedy, Kto, Jaki wyjazd; (2) Skąd i czym, Nocleg, **Budżet na osobę** (kwota w zł albo poziom); (3) szczegóły typu wyjazdu; (4) potrzeby ekipy.

1. `start_trip` zwraca pierwszą rundę: **Dokąd, Kiedy, Kto, Jaki wyjazd** (w tej kolejności). Model pisze tylko jedno zdanie („Uzupełnij formularz…”).
2. Użytkownik wypełnia rundę i klika **Zapisz odpowiedzi**. Widget sam wywołuje `update_brief`; kolejna runda zastępuje poprzednią w tym samym formularzu. W czacie nie pojawia się żadna wiadomość (hosty wkładają takie wiadomości do pola wpisywania i każą je wysłać ręcznie).
3. Model dostaje po cichu stan wywiadu przez `ui/update-model-context` (etap, kompletność, wklejony tekst).
4. Gdy brief jest gotowy, formularz pokazuje **„Wszystko jasne”** i przycisk **Generuj plan** – jedyna wiadomość widgetu do czatu: „Brief się zgadza – generuj plan. (Trip Planner, trip_id: …)”.

Każde pole zapisuje się w briefie: kierunek jako `{name}` (kraj i współrzędne ustala serwer – tabela krajów, potem geokoder), dni plaży, kondycja, wydarzenie i trasa mają własne pola. Tylko wklejone potwierdzenia rezerwacji trafiają do modelu jako tekst.

## Plan i publikacja – w tym samym oknie

Po kliknięciu **Generuj plan** formularz nie znika: pokazuje postęp („Sprawdzanie faktów i cen” → „Plan dni” → „Zakładki aplikacji” → „Podgląd”), odczytując go z ukrytego narzędzia `trip_progress` (widoczne tylko dla widgetu, `visibility: ["app"]`). Gdy Claude wywoła `preview_app`, w tym samym miejscu pojawia się podgląd aplikacji z przyciskiem **Opublikuj**, a po publikacji – link i wiadomość do ekipy z przyciskiem **Kopiuj**.

- Narzędzia planu (`save_itinerary`, `update_day`, `save_module`, `preview_app`, `publish_app`) **nie mają własnych widgetów** – każdy widget to nowe okno w czacie. Test `auth.test.ts` pilnuje listy narzędzi z widgetem.
- „Generuj plan”: widget najpierw zapisuje modelowi kontekst („przy następnej wiadomości wywołaj get_planning_context”), potem wysyła `ui/message`. Jeśli host jej nie dostarczy (claude.ai potrafi ją zgubić), po 20 s bez postępu formularz podpowiada: wyślij w czacie „generuj” (z przyciskiem kopiowania) – dowolna odpowiedź uruchamia plan.
- Komunikaty kontroli jakości są dla Claude, nie dla użytkownika: przy błędach formularz pisze tylko, że Claude jeszcze poprawia plan.
- **Propozycje** (moduł `offers`, zakładka „Propozycje”): gdy nocleg nie jest zarezerwowany albo przy podanym budżecie lecicie samolotem – noclegi, dolot, atrakcje z cenami i źródłami, szacunek na osobę obok budżetu.

## Przyciski a czat

claude.ai nie wysyła wiadomości z widgetu pewnie (`ui/message` trafia do pola wpisywania albo ginie). Dlatego jedyna wiadomość do czatu w całym flow to „Generuj plan” (z zapasowym „generuj”), a wszystko inne – zapis rund, wybór miejsc, podgląd, publikacja – dzieje się w widgecie.

## Zasady

- **Jeden następny krok.** Każdy wynik kończy się `NASTĘPNY KROK: …` i polem `next_step` w `structuredContent`.
- **„Nie wiem” nigdy nie zapętla.** Wymagane pytania mają wartości domyślne zapisywane jako założenie (do zmiany). Wyjątki: kierunek (`R1`), szczegóły wydarzenia (`T-EVENT-1`) i termin (`R2`, liczony w kodzie: sam miesiąc → tydzień od pierwszej soboty, „nie wiem” → tydzień w przyszłym miesiącu).
- **Pytanie bez odpowiedzi nie wraca** – drugi raz serwer przyjmuje wartość domyślną.
- **Błędy są dla modelu.** Każdy ma krok naprawy; w formularzu błąd pokazuje się przy przycisku, a użytkownik poprawia pole.
- **Wersje widgetów.** Adres zasobu ma skrót zawartości (`ui://trip-planner/questions.html?v=…`), więc host nie pokaże starej wersji z pamięci podręcznej.

Testy: `apps/widgets/test/e2e/widgets.spec.ts` – **pełny flow w jednym oknie** na prawdziwym serwerze (wywiad z „Nie wiem” w każdej rundzie, „Generuj plan” z wiadomością zgubioną przez hosta, plan zapisany przez model, podgląd, publikacja, dokładnie jedna wiadomość do czatu), `apps/widgets/test/form.test.ts` (pola zapisują się w briefie), `apps/mcp-server/test/flow.test.ts` (start, kraj z nazwy, `next_step`), `packages/onboarding/test/scenarios.test.ts` (brak pętli).

## Aktualizacja 2026-12-18 (Trip Planner, angielski)

- Hasło startowe: **„Plan with Trip Planner”**, prompt `plan_trip`, znacznik `NEXT STEP:`.
- Pusta odpowiedź w rundzie = „nie wiem” (formularz zawsze przechodzi dalej, także runda z samymi pytaniami opcjonalnymi).
- Formularz po ponownym otwarciu rozmowy wznawia się od stanu na serwerze (`trip_progress.interview`), a nie od pierwszej rundy, którą host odtwarza.
- „Generate plan” w claude.ai: host wkłada wiadomość do pola czatu z ostrzeżeniem i czeka na Enter – formularz od razu mówi „press Enter in the chat box”. Rozszerzenie Claude in Chrome blokuje automatyczne wysłanie takiej wiadomości, więc ten krok w teście na żywo robi człowiek.
- Hosty bez widgetów (Claude Code, MCP Inspector): `NEXT STEP` każe modelowi zadać pytania z listy w czacie.
- Stare adresy widgetów (inna wersja `?v=`, przestrzeń `ui://ruszamy/`) nadal otwierają aktualny formularz – hosty trzymają listę narzędzi w pamięci.

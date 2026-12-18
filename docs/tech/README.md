# Dokumentacja techniczna Trip Planner

Stan na 2026-10-24 (commit po fazach 0–7 i poprawkach z przeglądu kodu). Dokumenty produktowe: `docs/architecture.md` (zamysł), `docs/onboarding.md` (drzewo pytań). Ten katalog opisuje **to, co jest zbudowane**.

| Dokument                                                       | Zawartość                                                                              |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [01-architektura.md](01-architektura.md)                       | komponenty, przepływ danych, zależności pakietów, kluczowe decyzje                     |
| [02-model-danych.md](02-model-danych.md)                       | `TripDocument`, moduły i zakładki, motywy, RichText, `Brief`, błędy walidacji          |
| [03-onboarding.md](03-onboarding.md)                           | silnik pytań, punktacja, etapy, wnioskowanie, reguły pułapek (format danych)           |
| [04-serwer-mcp.md](04-serwer-mcp.md)                           | narzędzia MCP (wejścia, wyniki, widgety), składanie podróży, kontrola jakości, blokady |
| [05-autoryzacja.md](05-autoryzacja.md)                         | OAuth (serwer zasobów), tryb dev, wymagania Claude, WorkOS                             |
| [06-aplikacja-i-publikacja.md](06-aplikacja-i-publikacja.md)   | renderer, publikacja, funkcja brzegowa, Open Graph, PWA i offline, analityka, landing  |
| [07-widgety.md](07-widgety.md)                                 | widgety MCP Apps, budowanie do jednego pliku, host testowy                             |
| [08-baza-danych.md](08-baza-danych.md)                         | tabele, migracje, metryki bety                                                         |
| [09-testy.md](09-testy.md)                                     | zestawy testów, co sprawdzają, jak uruchamiać                                          |
| [10-bezpieczenstwo.md](10-bezpieczenstwo.md)                   | zagrożenia i zabezpieczenia                                                            |
| [11-konfiguracja-i-operacje.md](11-konfiguracja-i-operacje.md) | zmienne środowiskowe, skrypty, wdrożenie, monitorowanie                                |

Stan projektu, otwarte kwestie i kolejne kroki: [`docs/stan-projektu.md`](../stan-projektu.md).

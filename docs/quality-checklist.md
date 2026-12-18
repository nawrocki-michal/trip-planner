# Checklista jakości podróży (Faza 4)

Automatycznie (`preview_app` / `publish_app`, `apps/mcp-server/src/quality.ts`): pokrycie dni, warianty A/B/C, treść aktywnych modułów, źródła dla faktów, ceny bez źródeł. Ręcznie, dla każdej podróży testowej w Claude:

**Onboarding**
- [ ] Claude zadał dokładnie pytania z serwera, bez własnych, max 4 na raz.
- [ ] Po rdzeniu (dokąd, kiedy, kto) użytkownik dostał coś konkretnego (zarys dni).
- [ ] Pułapki kierunku pojawiły się bez pytania i są na liście.

**Plan**
- [ ] Każdy dzień na miejscu ma sensowne warianty (pogoda / forma / inne miejsce), decyzja zostaje na rano.
- [ ] Godziny i odległości są realne (dojazdy z `get_planning_context`, brak „teleportacji”).
- [ ] Dieta, poziom, dzieci z briefu widać w planie (nie tylko w briefie).
- [ ] Miejsca z TikToków są w planie (`place_id`) i na mapie.

**Fakty**
- [ ] Każda godzina otwarcia, cena, przepis ma źródło; źródła się otwierają (`node scripts/check-links.ts`).
- [ ] Nic nie jest zmyślone (sprawdź 5 losowych faktów).

**Aplikacja**
- [ ] Zakładki wynikają z briefu (dieta → Jedzenie + Zwroty, auto → Droga).
- [ ] Telefon: czytelne, bez ucinania tekstów; tryb ciemny; działa offline po pierwszym otwarciu.
- [ ] Podgląd linku w WhatsAppie/Messengerze ma obrazek, tytuł i daty.

| Podróż         | Typ                 | Wynik | Uwagi |
| -------------- | ------------------- | ----- | ----- |
| Kronplatz 2027 | narty, dieta, auto  |       |       |
| Lizbona 2027   | city break, samolot |       |       |
| Neapol 2027    | jedzenie, TikToki   |       |       |
| Makarska 2027  | plaża, dzieci, auto |       |       |
| Tatry 2027     | trekking, pociąg    |       |       |

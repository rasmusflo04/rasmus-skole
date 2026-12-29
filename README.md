# Rasmus skole

Én app med læreplan og øving for matte, betongrehab, drone, NDT og fysikk. Virker uten nett når den er lagt på hjemskjermen.

- `index.html` – forsiden (Nå, Fag, Plan, Bachelor, Bøker) og oppstart.
- `motor.js` – øvemotoren, felles for alle fag. Bygd fra «Betongrehab – øving».
- `fag/<id>.js` – innholdet for ett fag. Foreløpig bare `betong`.
- `offline.js` og `sw.js` – nedlasting av lyd og bruk uten nett.
- `tester/` – automatiske tester. Kjør `node --test` før og etter hver endring. Alle skal være grønne.
- `bok/<id>.bin` – boktekst, kryptert. Lages med `verktoy/krypter-bok.mjs`. Ukryptert boktekst og boknøkkelen skal aldri inn i dette repoet.

Lydfilene for betongrehab hentes foreløpig fra `rasmusflo04/betongrehab`.

Appen endres bare av app-chatten i prosjektet «Rasmus Skole». Bok-chattene leverer innhold.

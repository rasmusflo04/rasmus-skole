# Oppgåve 005

ID: 005
Tittel: Testar for kryptering av bøker og vern av boktekst
Godkjend: ja
Filer: tester/bokverktoy.test.mjs, funn/005.md
Merke: test
Utviklar: ledig
Kontrollør: ledig

Lag `tester/bokverktoy.test.mjs`. Bruk berre oppdikta bøker og nøklar som testen lagar sjølv, i ei mellombels mappe.

1. Ei bok som er kryptert med `verktoy/krypter-bok.mjs`, kan opnast att med same nøkkel og er heilt lik. Feil nøkkel gir feil.
2. Same bok kryptert to gonger gir ulike filer.
3. Manglande argument, bok utan id eller kapittel, og nøkkel med feil lengd gir feilkode og lagar inga fil.
4. Alle `bok/*.bin` i repoet startar med `RSB1`. Ikkje prøv å opne dei.
5. Repoet har ingen filer som ser ut som ein boknøkkel eller ukryptert bok. Testen skal fange ei slik fil om nokon legg henne inn ved eit uhell.

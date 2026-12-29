# Prosjekt

Prosjekt: rasmus-skole
Testkommando: node --test

## Reglar som gjeld berre her

- KI-teamet lagar **berre testar**. Appen blir endra av app-chatten i prosjektet «Rasmus Skole», slik README.md seier.
- Alle filer som finst på `main`, er appfiler. Dei blir aldri endra her. GitHub kontrollerer det.
- Repoet er **offentleg**. Skriv aldri personopplysingar, boktekst, boknøkkelen eller anna privat i filer, notat eller commits.
- `bok/*.bin` er kryptert. Ikkje prøv å opne dei. Bruk eigne, oppdikta data i testane.
- Bruk `tester/hjelpar/motor.mjs` for å prøve `motor.js`. Ikkje endre hjelpefila.

## Slik skriv vi ein god test

1. Test det appen skal gjere for brukaren, ikkje korleis koden er skriven.
2. Bevis at testen fangar feil: Endre ein **kopi** av appfila i minnet (`kjelde`) eller i ei mappe utanfor repoet, og sjå at testen blir raud. Skriv i notatet kva endringar du prøvde.
3. Finn du ein ekte feil i appen, så ikkje rett han. Skriv testen med `{ todo: "funn: ..." }`, og beskriv feilen i `funn/<oppgåve>.md`: kva brukaren merkar, korleis ein får han fram, og kva fil og linje det gjeld.
4. Er du usikker på kva appen skal gjere, så skriv det som spørsmål i same funnfil. Ikkje gjett.

Kontrolløren gjer punkt 2 på nytt med eigne endringar.

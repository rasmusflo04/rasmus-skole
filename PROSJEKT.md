# Prosjekt

Prosjekt: rasmus-skole
Testkommando: node --test
Regelkontroll frå: 2026-12-29 17:34 UTC
Hovudgrein: main
Testfiler: tester/*
Rettingar: ja
Rettingsutviklar: codex
Filer som kan rettast: motor.js, index.html, offline.js, sw.js, tester/*.test.mjs, funn/*.md

## Reglar som gjeld berre her

- KI-teamet lagar **testar** og **rettar feil**. Nye funksjonar og fagleg innhald høyrer til app-chatten og bok-chattane i prosjektet «Rasmus Skole». Rasmus opna for rettingar 29.12.2026.
- Filer som finst på `main`, er appfiler, bortsett frå testane i `tester/`. Berre oppgåver med `Type: retting` får endre dei, og berre filene som står i oppgåva. GitHub kontrollerer det.
- Ingen KI slår noko saman med `main`. Appen Rasmus brukar, blir først endra når han seier ja.
- Repoet er **offentleg**. Skriv aldri personopplysingar, boktekst, boknøkkelen eller anna privat i filer, notat eller commits.
- `bok/*.bin` er kryptert. Ikkje prøv å opne dei. Bruk eigne, oppdikta data i testane.
- Bruk `tester/hjelpar/motor.mjs` for å prøve `motor.js`. Ikkje endre hjelpefila.

## Testoppgåver

1. Test det appen skal gjere for brukaren, ikkje korleis koden er skriven.
2. Bevis at testen fangar feil: Endre ein **kopi** av appfila i minnet (`kjelde`) eller i ei mappe utanfor repoet, og sjå at testen blir raud. Skriv i notatet kva endringar du prøvde.
3. Finn du ein ekte feil i appen, så ikkje rett han i same oppgåve. Skriv testen med `{ todo: "funn: ..." }`, og beskriv feilen i `funn/<oppgåve>.md`: kva brukaren merkar, korleis ein får han fram, og kva fil og linje det gjeld.
4. Er det klart kva som er rett, så føreslå ei retting i `rettingar/<oppgåve>a.md` (så `b`, `c` ...). Ho blir ei oppgåve når den andre KI-en godkjenner arbeidet ditt:

   ```
   ID: 004a
   Tittel: Kort og konkret
   Type: retting
   Filer: sw.js, tester/offline.test.mjs, funn/004a.md

   Krav til rettinga, nummererte. Kva må framleis verke som før?
   ```
5. Er det eit val, eller er du usikker på kva appen skal gjere, så skriv eit spørsmål til Rasmus i funnfila. Ikkje gjett, og ikkje føreslå retting.

Kontrolløren gjer punkt 2 på nytt med eigne endringar. Kontrolløren vurderer òg om føreslåtte rettingar gjeld ekte feil med eitt klart rett svar. Gjer dei ikkje det, er det eit funn.

## Rettingsoppgåver

1. Sjå først at testen feilar på den gamle koden. Fjern så `todo`-merket. Elles skal testen stå som han er. Må han endrast, så grunngi det i notatet.
2. Gjer den minste endringa som løyser feilen. Rydd ikkje i anna kode.
3. Framgangen til brukaren skal aldri gå tapt. Data som er lagra med den gamle appen, må framleis verke.
4. Alle testar skal vere grøne til slutt.
5. Skriv `funn/<oppgåve>.md` for Rasmus i vanleg språk, høgst ti linjer: kva som var feil, kva som er endra, kva han vil merke, og korleis ein går tilbake.

Når Rasmus har sagt ja og ei retting går inn i `main`, skal den som legg henne ut (hovudchatten eller app-chatten):

- heve versjonen i `index.html` **og** cachenummeret (`rs-app-vNN`) i `sw.js`
- sørgje for at «Rasmus skole» på claude.ai får dei same filene. Dei to utgåvene må kunne lese framgangskodane til kvarandre.
- køyre `node --test` og hente `main` inn i `team/grunnlag` etterpå

Kontrolløren køyrer testen på gammal og ny kode, prøver eigne grensetilfelle og gammal lagra framgang, og ser at testane ikkje er gjorde svakare.

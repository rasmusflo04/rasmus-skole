# Oppgåve 004

ID: 004
Tittel: Testar for bruk utan nett
Godkjend: ja
Filer: tester/offline.test.mjs, funn/004.md
Merke: test
Utviklar: ledig
Kontrollør: ledig

Lag `tester/offline.test.mjs` for `sw.js` og `manifest.webmanifest`. Last `sw.js` i minnet med eigne, enkle etterlikningar av `caches` og `fetch`.

1. Alle filer i `SKALL` finst i repoet. Alle fag i `fag/` og alle skript som `index.html` lastar frå same repo, er med.
2. Ikona i manifestet finst.
3. Svar på delar av ei lydfil er rette: frå start, midt i, siste N byte, open slutt, slutt etter filstorleiken og start etter filstorleiken (416). Kontroller både innhald og `Content-Range`.
4. Ved ny versjon blir gamle `rs-app-`-lager sletta, men lydlagra blir ikkje rørte.
5. Utan nett får brukaren den lagra appen.

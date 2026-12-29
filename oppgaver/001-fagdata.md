# Oppgåve 001

ID: 001
Tittel: Testar for faginnhaldet
Godkjend: ja
Filer: tester/fagdata.test.mjs, funn/001.md
Merke: test
Utviklar: ledig
Kontrollør: ledig

Lag `tester/fagdata.test.mjs`. Testane skal gjelde alle fag i `fag/`, også fag som kjem seinare. Bruk `lastFag`.

1. Kvart fag har id, tittel og ein lagringsnøkkel. Ingen to fag har same id eller same lagringsnøkkel.
2. Alle kort-id-ar er unike i faget, både spørsmål og nøkkeltal. Ingen spørsmål eller svar er tomme.
3. Kvart fleirvalsspørsmål har eitt rett svar og minst to feil svar. Det rette svaret står ikkje blant dei feile, og ingen feil svar er like.
4. Kapittelnummer er unike, og kvart kapittel med prøve har spørsmål.
5. Viser faget til lyd, finst det ei fil i fillista for kvart lydkapittel.

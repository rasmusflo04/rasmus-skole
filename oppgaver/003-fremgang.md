# Oppgåve 003

ID: 003
Tittel: Testar for lagring og flytting av framgang
Godkjend: ja
Filer: tester/fremgang.test.mjs, funn/003.md
Merke: test
Utviklar: ledig
Kontrollør: ledig

Lag `tester/fremgang.test.mjs`. Målet er at brukaren aldri mistar framgang. Bruk `lastMotor`.

1. `lagKode` og `lesKode` gir same framgang tilbake, også med mykje data, æ, ø og å, og når koden er limt inn med tekst og linjeskift rundt.
2. Den gamle kodeforma kan framleis lesast. Ukjend tekst gir feil og endrar ingenting.
3. `flett` held på det nyaste for kvart kort, uansett kva eining som blir fletta først. Å flette same data to gonger endrar ingenting.
4. Beste prøveresultat går aldri ned ved fletting, og øvingsdagar frå begge einingane blir med.
5. Øydelagd eller uventa lagra data (feil type, manglande felt, ugyldig JSON) stoppar ikkje appen, og gyldig framgang i same data blir teken vare på.

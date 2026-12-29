# Oppgåve 007

ID: 007
Tittel: Rett import av framgang med tekst etter koden
Type: retting
Forelder: 003
Godkjend: ja
Filer: motor.js, tester/fremgang.test.mjs, funn/007.md
Merke: test
Utviklar: codex
Kontrollør: ledig

Les `funn/003.md`. Import kan feile når det står tekst etter koden. Hos hovudchatten kom feilen ikkje fram i Node 22, men Codex fekk han i Node 24. Nettlesarar kan altså òg vere ulike.

1. Vis først at feilen er ekte, og skriv kva versjon du brukte. Får du han ikkje fram, så slepp oppgåva og skriv det.
2. Koden skal kunne lesast med tekst og linjeskift før og etter, same kva versjon som blir brukt.
3. Koder som er laga med den gamle appen, og den gamle kodeforma, skal framleis kunne lesast.
4. Ei øydelagd eller avkorta kode skal gi feil og ikkje endre framgangen. Data skal aldri bli lesne halvvegs.
5. Koden skal framleis tole at ei meldingsteneste deler han over fleire linjer.

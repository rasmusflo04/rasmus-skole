# Oppgåve 006

ID: 006
Tittel: Rett døgnskiftet til norsk tid
Type: retting
Forelder: 002
Godkjend: ja
Filer: motor.js, tester/ovelse.test.mjs, funn/006.md
Merke: test
Utviklar: ledig
Kontrollør: ledig

Les `funn/002.md`. Appen skiftar dag ved midnatt UTC, altså kl. 01 eller 02 norsk tid.

1. Appen skal skifte dag ved midnatt i `Europe/Oslo`, vinter og sommar, uansett kva tidssone eininga er stilt til.
2. Det gjeld nye kort per dag, dagar på rad, dato på prøver og dato i filnamnet ved eksport.
3. `rekke` skal følgje kalenderdagar. Prøv òg dagane med overgang til sommartid og vintertid, månadsskifte og nyttår.
4. Øvingsdagar og framgang som er lagra frå før, skal vere uendra og telje som før. Fletting mellom to einingar skal framleis verke.
5. Tida til neste repetisjon av eit kort skal ikkje endrast.

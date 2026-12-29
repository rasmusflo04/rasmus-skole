import test from "node:test";
import assert from "node:assert/strict";
import { lastMotor } from "./hjelpar/motor.mjs";

const NO = "2026-02-10T11:00:00Z";
const T = Date.parse(NO);
const dag = "2026-02-10";
const a = "kort-æ", b = "kort-ø", c = "kort-å", d = "kort-nytt";
const fagdata = () => ({
  id: "prove", nokkel: "prove-fremgang", tittel: "Oppdikta fag",
  kap: [{ nr: 1, tittel: "Oppdikta kapittel", kort: [a, b, c, d].map(id => ({
    id, q: "Oppdikta spørsmål", a: "Oppdikta svar",
  })) }],
});
const motor = lagra => lastMotor({ data: fagdata(), no: NO, lagra });
// Objekt frå ei anna VM har andre prototypar. Samanlikn JSON-data, slik dei blir lagra.
const json = x => JSON.parse(JSON.stringify(x));
const kort = (t, boks, n, r = n) => ({ b: boks, due: t + 86_400_000, n, r, t });
const framgang = (felt = {}) => ({
  kort: {}, dager: [], modus: "flash", nyeIdag: { dato: "", n: 0 },
  tester: {}, lyd: {}, ...felt,
});

test("Framgang frå ei øving overlever lagring og ny opning", () => {
  const m = motor();
  m.vurder(a, 2);
  m.vurder(b, 0);
  const lagra = m.lager.get(m.NOKKEL);
  assert.equal(typeof lagra, "string", "øvinga må lagrast utan eksport");
  const ny = motor(lagra);
  assert.deepEqual(json(ny.S), json(m.S));
  assert.deepEqual(json(ny.S.dager), [dag]);
  assert.equal(ny.st(a).n, 1);
  assert.equal(ny.st(b).n, 1);
});

test("Eksport og import tek vare på mykje framgang og norske teikn", async () => {
  // Mange ulike kort og tidsstempel, slik at dette også prøver større kodar.
  const mange = Object.fromEntries(Array.from({ length: 1800 }, (_, i) => [
    `kort-æøå-${i}`, kort(T - i * 9137, i % 7, 1 + i % 23, i % 17),
  ]));
  const venta = framgang({
    kort: mange, dager: ["2026-02-08", "2026-02-09", dag], modus: "forhor",
    nyeIdag: { dato: dag, n: 8 }, tester: { "1": { dato: dag, best: 95 } },
    lyd: { "lyd-æøå": { pos: 42, ferdig: false, t: T } },
  });
  const m = motor(venta);
  const kode = await m.lagKode();
  assert.deepEqual(json(await m.lesKode(kode)), venta);
  const ny = motor();
  ny.flett(await ny.lesKode(kode));
  assert.deepEqual(json(ny.S), venta);
});

test("Koden kan limast inn med tekst framfor og linjeskift rundt og inni", async () => {
  const m = motor();
  m.vurder(a, 2);
  const kode = await m.lagKode();
  // Simuler overføring som legg inn linjeskift i den samanhengande koden.
  const broten = kode.slice(0, 18) + "\r\n  " + kode.slice(18);
  assert.deepEqual(json(await m.lesKode("Her er framgangen:\n\n" + broten + "\n\t")), json(m.S));
});

test("Koden kan limast inn med tekst etter koden også", async () => {
  const m = motor();
  m.vurder(a, 2);
  const kode = await m.lagKode();
  assert.deepEqual(json(await m.lesKode("Her er framgangen:\n" + kode + "\nTakk")), json(m.S));
});

test("Eldre BRF2-kodar kan framleis lesast", async () => {
  const m = motor();
  m.vurder(a, 2);
  const kode = await m.lagKode();
  const data = kode.match(/^BRF3:\d+:[0-9a-f]+:(.*)$/s)[1];
  assert.deepEqual(json(await m.lesKode("Melding før\\nBRF2:" + data + "\\nTakk")), json(m.S));
});

test("Øydelagd og avkorta BRF3 gir feil utan å endre framgangen", async () => {
  const m = motor();
  m.vurder(a, 2);
  const før = json(m.S);
  const kode = await m.lagKode();
  const delar = kode.match(/^BRF3:(\d+):([0-9a-f]{8}):(.*)$/s);
  assert.ok(delar, "lagKode må lage BRF3 med lengd og kontrollsum");
  const [_, lengde, sum, data] = delar;
  const byte = data[72] === "a" ? "b" : "a";
  const øydelagd = data.slice(0, 72) + byte + data.slice(73);
  await assert.rejects(() => m.lesKode(`tekst før\nBRF3:${lengde}:${sum}:${øydelagd}\ntekst etter`));
  assert.deepEqual(json(m.S), før);
  await assert.rejects(() => m.lesKode(kode.slice(0, -1)));
  assert.deepEqual(json(m.S), før);
});

test("Den gamle JSON-koden kan framleis lesast uavhengig av eksportformatet", async () => {
  const venta = framgang({ kort: { [b]: kort(T, 3, 6) }, dager: [dag], tester: { "1": { best: 82, dato: dag } } });
  const inn = "Framgang frå den gamle appen:\nBETONGREHAB-FREMGANG:" + JSON.stringify(venta) + "\n";
  const m = motor();
  const lesen = await m.lesKode(inn);
  assert.deepEqual(json(lesen), venta);
  m.flett(lesen);
  assert.deepEqual(json(m.S), venta);
});

test("Ukjend tekst eller øydelagd kode gir feil utan å endre framgangen", async () => {
  const m = motor();
  m.vurder(a, 2);
  const før = json(m.S);
  const lagra = m.lager.get(m.NOKKEL);
  for (const tekst of ["", "Dette er ikkje framgang", "BETONGREHAB-FREMGANG:{", "BRF2:AAAA"]) {
    await assert.rejects(() => m.lesKode(tekst), `avvis ${JSON.stringify(tekst)}`);
    assert.deepEqual(json(m.S), før);
    assert.equal(m.lager.get(m.NOKKEL), lagra);
  }
});

test("Nyaste kort vinn i begge flettingsretningar, også med berre 1 ms skilnad", () => {
  // Nyaste kort har lågare meistring på eitt kort: det er tid, ikkje poeng, som avgjer.
  const A = framgang({ kort: { [a]: kort(T, 4, 5), [b]: kort(T + 1, 0, 7, 1), [c]: kort(T, 1, 1) } });
  const B = framgang({ kort: { [a]: kort(T + 1, 1, 6, 2), [b]: kort(T, 5, 6), [d]: kort(T, 1, 1) } });
  const venta = { [a]: B.kort[a], [b]: A.kort[b], [c]: A.kort[c], [d]: B.kort[d] };
  for (const [fyrst, sist] of [[A, B], [B, A]]) {
    const m = motor(json(fyrst));
    m.flett(json(sist));
    assert.deepEqual(json(m.S.kort), venta);
    const fletta = json(m.S);
    m.flett(json(sist));
    assert.deepEqual(json(m.S), fletta, "ny fletting av same framgang må vere idempotent");
    m.flett(json(fyrst));
    assert.deepEqual(json(m.S), fletta, "gammal framgang må heller ikkje overskrive");
  }
});

test("Beste prøveresultat og alle øvingsdagar blir med, uavhengig av retning", () => {
  const A = framgang({
    tester: { "1": { dato: "2026-02-08", best: 100 }, "2": { dato: dag, best: 60 }, "3": { dato: dag, best: 0 } },
    dager: ["2026-02-08", dag],
  });
  const B = framgang({
    tester: { "1": { dato: dag, best: 60 }, "2": { dato: "2026-02-09", best: 90 }, "4": { dato: dag, best: 75 } },
    dager: ["2026-02-09", dag],
  });
  for (const [fyrst, sist] of [[A, B], [B, A]]) {
    const m = motor(json(fyrst));
    m.flett(json(sist));
    assert.deepEqual(Object.fromEntries(Object.entries(m.S.tester).map(([nr, t]) => [nr, t.best])),
      { "1": 100, "2": 90, "3": 0, "4": 75 });
    assert.deepEqual(json(m.S.dager).sort(), ["2026-02-08", "2026-02-09", dag]);
    const før = json(m.S);
    m.flett(json(sist));
    assert.deepEqual(json(m.S), før);
  }
});

test("Ugyldig JSON, feil topptype og manglande felt hindrar ikkje ny øving", () => {
  for (const lagra of ["{", "null", "42", "[]", "\"tekst\"", "{}",
    { kort: "feil", dager: false, tester: [], modus: 1, lyd: 7, nyeIdag: [] }]) {
    const m = motor(lagra);
    m.vurder(d, 2);
    assert.equal(m.st(d).n, 1);
    assert.equal(m.st(d).b, 1);
    const ny = motor(m.lager.get(m.NOKKEL));
    assert.equal(ny.st(d).n, 1);
    assert.ok(ny.S.dager.includes(dag));
  }
});

test("Gyldige delar av øydelagd lagring blir tekne vare på", () => {
  const gyldigKort = kort(T - 500, 3, 8, 5);
  const gyldigTest = { dato: dag, best: 86 };
  const gyldigLyd = { pos: 18, ferdig: false, t: T };
  const m = motor({
    kort: { [a]: gyldigKort, [b]: null, [c]: { b: 2, n: 2, due: "feil" } },
    dager: [dag, null, 123], tester: { "1": gyldigTest, "2": false },
    lyd: { god: gyldigLyd, feil: [] }, nyeIdag: null, modus: 7,
  });
  const sjekk = n => {
    assert.deepEqual(json(n.S.kort[a]), gyldigKort);
    assert.equal(n.S.kort[c].b, 2, "gyldig boks i ufullstendig kort");
    assert.equal(n.S.kort[c].n, 2, "gyldig øvingstal i ufullstendig kort");
    assert.deepEqual(json(n.S.tester["1"]), gyldigTest);
    assert.deepEqual(json(n.S.lyd.god), gyldigLyd);
    assert.deepEqual(json(n.S.dager), [dag]);
  };
  sjekk(m);
  m.vurder(d, 2);
  assert.equal(m.st(d).n, 1);
  sjekk(motor(m.lager.get(m.NOKKEL)));
});

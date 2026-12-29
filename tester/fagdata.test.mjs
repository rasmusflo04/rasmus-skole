// Prøver faginnhaldet i alle filer i fag/. Nye fag blir med av seg sjølve.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { lastFag } from "./hjelpar/motor.mjs";

const fagIdar = readdirSync(new URL("../fag/", import.meta.url)).filter(f => f.endsWith(".js")).map(f => f.slice(0, -3)).sort();

// Teksten slik brukaren ser han: usynlege teikn og ekstra mellomrom tel ikkje.
// Store og små bokstavar er framleis ulike, for «mW» og «MW» er to ulike svar.
const tekst = v => (typeof v === "string" || typeof v === "number")
  ? String(v).normalize("NFC").replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, "").replace(/\s+/g, " ").trim() : "";
const like = liste => [...new Set(liste.filter((v, i) => liste.indexOf(v) < i))];
const kapitla = d => [...(d.grunn ?? []), ...(d.kap ?? [])];

/** Alle prøvene: grunnkurset har prøva i kapittelet, hovudboka har henne i «mcq». */
const prover = d => [
  ...(d.grunn ?? []).map(k => [String(k.nr), k.mcq]),
  ...Object.entries(d.mcq ?? {}),
];
const sporsmal = d => prover(d).flatMap(([, l]) => Array.isArray(l) ? l : []);

// Kvar kontroll gir ei liste med feil. Tom liste er godkjent.
function identitet(d) {
  return ["id", "tittel", "nokkel"].filter(f => typeof d[f] !== "string" || !tekst(d[f])).map(f => `manglar ${f}`);
}

function ulikeFag(alle) {
  return ["id", "nokkel"].flatMap(f => like(alle.map(d => d[f])).map(v => `fleire fag har ${f} «${v}»`));
}

function kort(d) {
  const feil = [], idar = [];
  for (const k of kapitla(d)) {
    if (!Array.isArray(k.kort)) feil.push(`kapittel ${k.nr} manglar kortliste`);
    for (const c of [...(k.kort ?? []), ...(k.tall ?? [])]) {
      idar.push(tekst(c.id));
      if (!tekst(c.id)) feil.push(`kort utan id i kapittel ${k.nr}`);
      for (const f of ["q", "a"]) if (!tekst(c[f])) feil.push(`kort ${c.id} har tom ${f}`);
    }
    // Appen viser «hel» som svar på nøkkeltala.
    for (const c of k.tall ?? []) if (!tekst(c.hel)) feil.push(`nøkkeltal ${c.id} har tom hel`);
  }
  if (!idar.length) feil.push("faget har ingen kort");
  return [...feil, ...like(idar).map(id => `kort-id «${id}» er brukt fleire gonger`)];
}

function fleirval(d) {
  const feil = [];
  for (const o of sporsmal(d)) {
    const namn = `spørsmål ${o.id}`;
    if (!tekst(o.q)) feil.push(`${namn} er tomt`);
    if (!tekst(o.rett)) feil.push(`${namn} manglar eitt rett svar`);
    const gale = Array.isArray(o.feil) ? o.feil.map(tekst) : [];
    if (gale.length < 2) feil.push(`${namn} har færre enn to feil svar`);
    if (gale.includes("")) feil.push(`${namn} har eit tomt feil svar`);
    if (gale.includes(tekst(o.rett))) feil.push(`${namn} har det rette svaret blant dei feile`);
    if (like(gale).length) feil.push(`${namn} har like feil svar`);
  }
  return feil;
}

function kapittel(d) {
  // Appen slår opp på nummeret som tekst, så 1 og "1" er same kapittel.
  const nr = kapitla(d).map(k => tekst(k.nr));
  return [
    ...nr.filter(n => !n).map(() => "kapittel utan nummer"),
    ...like(nr).map(n => `kapittel ${n} finst fleire gonger`),
    ...prover(d).filter(([, l]) => !Array.isArray(l) || !l.length).map(([n]) => `prøva i kapittel ${n} har ingen spørsmål`),
    ...Object.keys(d.mcq ?? {}).filter(n => !nr.includes(n)).map(n => `prøva ${n} høyrer ikkje til noko kapittel`),
  ];
}

function lyd(d) {
  const filer = new Set((d.filer ?? []).map(f => f[0]));
  return (d.lyd ?? []).filter(l => !filer.has(`${l.id}.mp3`)).map(l => `lydkapittel ${l.id} manglar i fillista`);
}

// ---------- faga i appen ----------
test("det finst fag å prøve", () => assert.ok(fagIdar.length > 0));
test("ingen fag deler id eller lagringsnøkkel", () => assert.deepEqual(ulikeFag(fagIdar.map(id => lastFag(id))), []));
for (const id of fagIdar) {
  test(`${id}: har id, tittel og lagringsnøkkel`, () => assert.deepEqual(identitet(lastFag(id)), []));
  test(`${id}: korta har unike id-ar og ingen tomme tekstar`, () => assert.deepEqual(kort(lastFag(id)), []));
  test(`${id}: fleirvalsspørsmåla har eitt rett svar og ulike feil svar`, () => assert.deepEqual(fleirval(lastFag(id)), []));
  test(`${id}: kapittelnummer er unike, og prøvene har spørsmål`, () => assert.deepEqual(kapittel(lastFag(id)), []));
  test(`${id}: kvart lydkapittel har ei lydfil`, () => assert.deepEqual(lyd(lastFag(id)), []));
}

// ---------- kontrollane fangar feil (oppdikta fag) ----------
const oppdikta = () => ({
  id: "prove", tittel: "Prøve", nokkel: "prove-v1",
  grunn: [{ nr: "G1", kort: [{ id: "g1-1", q: "Kva?", a: "Det" }], tall: [],
    mcq: [{ id: "gm1", q: "Kva?", rett: "A", feil: ["B", "C"] }] }],
  kap: [
    { nr: 1, kort: [{ id: "1-1", q: "Kva?", a: "Dette" }], tall: [{ id: "t1", q: "____ m", a: "5", hel: "5 m" }] },
    { nr: 2, kort: [], tall: [] },   // eit kapittel utan prøve er lov
  ],
  mcq: { 1: [{ id: "m1", q: "Kva?", rett: "mW", feil: ["MW", "kW"] }] },
  lyd: [{ id: "h01" }], filer: [["h01.mp3", 1]],
});

test("eit rett fag blir godkjent", () => {
  for (const k of [identitet, kort, fleirval, kapittel, lyd]) assert.deepEqual(k(oppdikta()), [], k.name);
  assert.deepEqual(ulikeFag([oppdikta(), { ...oppdikta(), id: "anna", nokkel: "anna-v1" }]), []);
});

const skadar = [
  [identitet, "tom tittel", d => { d.tittel = " "; }],
  [identitet, "manglande id", d => { delete d.id; }],
  [identitet, "manglande lagringsnøkkel", d => { delete d.nokkel; }],
  [kort, "nøkkeltal med same id som eit spørsmål", d => { d.kap[0].tall[0].id = "1-1"; }],
  [kort, "same kort-id i grunnkurs og hovudbok", d => { d.grunn[0].kort[0].id = "1-1"; }],
  [kort, "tomt spørsmål", d => { d.kap[0].kort[0].q = ""; }],
  [kort, "svar med berre mellomrom", d => { d.kap[0].kort[0].a = "\u00a0 "; }],
  [kort, "tomt svar på nøkkeltal", d => { d.kap[0].tall[0].a = ""; }],
  [kort, "tom heil setning på nøkkeltal", d => { delete d.kap[0].tall[0].hel; }],
  [fleirval, "tomt fleirvalsspørsmål", d => { d.mcq[1][0].q = ""; }],
  [fleirval, "manglande rett svar", d => { delete d.mcq[1][0].rett; }],
  [fleirval, "to rette svar", d => { d.mcq[1][0].rett = ["A", "B"]; }],
  [fleirval, "berre eitt feil svar", d => { d.mcq[1][0].feil.pop(); }],
  [fleirval, "tomt feil svar", d => { d.mcq[1][0].feil[0] = ""; }],
  [fleirval, "rett svar blant dei feile", d => { d.mcq[1][0].feil[0] = "mW "; }],
  [fleirval, "like feil svar", d => { d.mcq[1][0].feil = ["kW", "k\u200bW"]; }],
  [fleirval, "like feil svar i grunnkurset", d => { d.grunn[0].mcq[0].feil = ["B", "B"]; }],
  [kapittel, "same kapittelnummer to gonger", d => { d.kap[1].nr = 1; }],
  [kapittel, "same kapittelnummer som tal og tekst", d => { d.kap[1].nr = "1"; }],
  [kapittel, "tom prøve", d => { d.mcq[1] = []; }],
  [kapittel, "grunnkurs utan prøve", d => { delete d.grunn[0].mcq; }],
  [kapittel, "prøve utan kapittel", d => { d.mcq[9] = d.mcq[1]; }],
  [lyd, "manglande lydfil", d => { d.filer = [["h01.json", 1]]; }],
  [lyd, "manglande filliste", d => { delete d.filer; }],
];
for (const [kontroll, namn, skad] of skadar) {
  test(`fangar: ${namn}`, () => {
    const d = oppdikta();
    skad(d);
    assert.notDeepEqual(kontroll(d), []);
  });
}
test("fangar: to fag med same id eller lagringsnøkkel", () => {
  assert.equal(ulikeFag([oppdikta(), { ...oppdikta(), nokkel: "anna" }]).length, 1);
  assert.equal(ulikeFag([oppdikta(), { ...oppdikta(), id: "anna" }]).length, 1);
});

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createDecipheriv, randomBytes, webcrypto } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROT = fileURLToPath(new URL("../", import.meta.url));
const VERKTOY = join(ROT, "verktoy", "krypter-bok.mjs");

// Alt her er oppdikta. Nøklane blir laga på nytt kvar gong og finst berre i ei mellombels mappe.
const nyBok = () => ({
  id: "prove", tittel: "Oppdikta bok – æøå", versjon: "0.1",
  kapitler: [
    { nr: 1, tittel: "Første kapittel", html: "<p>Oppdikta «tekst» med æ, ø, å, ≤ 5 °C og 🚁.</p>\n" },
    { nr: 2, tittel: "Andre kapittel", html: "", tal: [0, -1.5, null, true] },
  ],
});
const nyNokkel = (n = 32) => randomBytes(n).toString("base64");

function mappe(t) {
  const m = mkdtempSync(join(tmpdir(), "bokprove-"));
  t.after(() => rmSync(m, { recursive: true, force: true }));
  return m;
}
const skrivJson = (m, namn, data) => writeFileSync(join(m, namn), typeof data === "string" ? data : JSON.stringify(data));
const krypter = (m, ...arg) => spawnSync(process.execPath, [VERKTOY, ...arg], { cwd: m, encoding: "utf8", timeout: 30_000 });

function lagBin(m, bok, k, ut = "ut.bin") {
  skrivJson(m, "inn.json", bok);
  skrivJson(m, "hemmeleg.json", { k });
  const r = krypter(m, "inn.json", "hemmeleg.json", ut);
  assert.equal(r.status, 0, r.stderr);
  return readFileSync(join(m, ut));
}

// Uavhengig lesar av det dokumenterte formatet: RSB1 + iv (12) + kryptert + merke (16).
function opne(bin, k) {
  assert.equal(bin.subarray(0, 4).toString("latin1"), "RSB1");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(k, "base64"), bin.subarray(4, 16));
  d.setAuthTag(bin.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(bin.subarray(16, -16)), d.final()]).toString("utf8"));
}

// Den ekte lesaren i index.html, med oppdikta nett og nøkkel.
async function opneIAppen(bin, k) {
  const html = readFileSync(join(ROT, "index.html"), "utf8");
  const fra = html.indexOf("async function hentBok("), til = html.indexOf("/* Boktekst kommer som HTML", fra);
  assert.ok(fra > 0 && til > fra, "fann ikkje boklesaren i index.html");
  const hentBok = vm.runInNewContext(`var bokMinne={};${html.slice(fra, til)};hentBok`, {
    PAGES: true, synk: { boknokkel: async () => k, konfig: () => ({}) },
    fetch: async () => new Response(bin), crypto: webcrypto, atob, Uint8Array, TextDecoder,
  });
  return JSON.parse(JSON.stringify(await hentBok("prove")));
}

test("Kryptert bok kan opnast med same nøkkel og er heilt lik", async t => {
  const m = mappe(t), bok = nyBok(), k = nyNokkel();
  const bin = lagBin(m, bok, k);
  assert.deepEqual(opne(bin, k), bok);
  assert.deepEqual(await opneIAppen(bin, k), { bok }, "appen må kunne opne det verktøyet lagar");
  assert.ok(!bin.includes("Oppdikta") && !bin.includes("kapitler"), "boktekst ligg ope i den krypterte fila");
  assert.ok(!bin.includes(Buffer.from(k, "base64")) && !bin.includes(k), "nøkkelen ligg i den krypterte fila");
});

test("Feil nøkkel eller endra fil gir feil, aldri boktekst", async t => {
  const m = mappe(t), k = nyNokkel(), bin = lagBin(m, nyBok(), k);
  const feil = Buffer.from(k, "base64");
  feil[31] ^= 1; // berre éin bit skil
  const endra = Buffer.from(bin);
  endra[20] ^= 1;
  for (const [namn, b, n] of [["feil nøkkel", bin, feil.toString("base64")], ["endra fil", endra, k]]) {
    assert.throws(() => opne(b, n), undefined, namn);
    const r = await opneIAppen(b, n);
    assert.ok(r.feil && !r.bok, `${namn}: appen skal vise ei feilmelding`);
  }
});

test("Same bok kryptert to gonger gir ulike filer", t => {
  const m = mappe(t), bok = nyBok(), k = nyNokkel();
  const a = lagBin(m, bok, k, "a.bin"), b = lagBin(m, bok, k, "b.bin");
  assert.notDeepEqual(a.subarray(4, 16), b.subarray(4, 16), "iv må vere ny kvar gong");
  assert.notDeepEqual(a.subarray(16), b.subarray(16), "innhaldet må vere ulikt");
  assert.deepEqual(opne(a, k), opne(b, k));
});

const utan = felt => { const b = nyBok(); delete b[felt]; return b; };
const UGYLDIG = {
  "ingen argument": { arg: [] },
  "berre bok": { arg: ["inn.json"] },
  "utan utfil": { arg: ["inn.json", "hemmeleg.json"] },
  "bok utan id": { bok: () => utan("id") },
  "bok med tom id": { bok: () => ({ ...nyBok(), id: "" }) },
  "bok utan kapittel-liste": { bok: () => utan("kapitler") },
  "kapittel som ikkje er ei liste": { bok: () => ({ ...nyBok(), kapitler: { 1: "tekst" } }) },
  "bok som ikkje er JSON": { bok: () => "ikkje json" },
  "nøkkelfil utan nøkkel": { nokkel: () => ({}) },
  "tom nøkkel": { nokkel: () => ({ k: "" }) },
  // 16 og 24 byte er gyldige AES-nøklar, men ikkje AES-256.
  ...Object.fromEntries([16, 24, 31, 33, 64].map(n => [`nøkkel på ${n} byte`, { nokkel: () => ({ k: nyNokkel(n) }) }])),
};
for (const [namn, { arg = ["inn.json", "hemmeleg.json", "ut.bin"], bok = nyBok, nokkel = () => ({ k: nyNokkel() }) }] of Object.entries(UGYLDIG)) {
  test(`Ugyldig bruk gir feilkode og inga fil: ${namn}`, t => {
    const m = mappe(t);
    skrivJson(m, "inn.json", bok());
    skrivJson(m, "hemmeleg.json", nokkel());
    const r = krypter(m, ...arg);
    assert.ok(r.status > 0, `venta feilkode, fekk ${r.status}`);
    assert.notEqual(r.stderr.trim(), "", "feilen må forklarast");
    assert.deepEqual(readdirSync(m).sort(), ["hemmeleg.json", "inn.json"], "det skal ikkje bli laga noka fil");
  });
}

// ---------- vern av repoet ----------

/** Filer som er lagra i Git, eller som kan bli det. Ignorerte filer tel først når nokon tvingar dei inn. */
function repofiler(rot) {
  return execFileSync("git", ["-C", rot, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", maxBuffer: 1e8 })
    .split("\0").filter(f => f && lstatSync(join(rot, f), { throwIfNoEntry: false })?.isFile());
}

const er32 = s => Buffer.from(s, "base64").length === 32;

function tekstAv(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return b.toString("utf16le").slice(1); // vanleg frå Windows
  return b.toString("utf8").replace(/^\uFEFF/, "");
}

/** Kvifor fila ser ut som ein boknøkkel eller ei ukryptert bok. Tom liste er greitt. Gjengir aldri innhaldet. */
function mistenkt(fil, b) {
  const grunnar = [], tekst = tekstAv(b);
  if (/n(ø|o|oe)kkel[^/]*\.(json|txt|key)$/i.test(fil)) grunnar.push("namnet er eit nøkkelnamn");
  if (/(^|\/)bok\//i.test(fil) && !/\.bin$/.test(fil)) grunnar.push("bok/ skal berre ha krypterte .bin-filer");
  if (/\.(epub|pdf|docx)$/i.test(fil)) grunnar.push("dokumentfil som kan vere ei bok");
  // 32 byte i base64 er 43 teikn og eitt «=». Kontrollsummar som «sha256-...» er ikkje nøklar.
  if (/(?<![A-Za-z0-9+/_-])[A-Za-z0-9+/_-]{43}=(?!=)/.test(tekst)) grunnar.push("har ein base64-verdi på 32 byte");
  for (const [, v] of tekst.matchAll(/(?<![\w$])["']?k["']?\s*[:=]\s*["']([A-Za-z0-9+/_-]{43})["']/g))
    if (er32(v)) grunnar.push("har ein nøkkel i feltet k");
  if (/^[A-Za-z0-9+/_-]{43}$/.test(tekst.trim())) grunnar.push("er berre ein base64-verdi på 32 byte");
  if (b.length === 32 && b.some(x => x > 126 || (x < 32 && ![9, 10, 13].includes(x)))) grunnar.push("er 32 rå byte");
  if (/"kapitler"\s*:\s*\[\s*[{["]/.test(tekst)) grunnar.push("har kapittel frå ei ukryptert bok");
  return grunnar;
}
const leit = rot => repofiler(rot).flatMap(f => mistenkt(f, readFileSync(join(rot, f))).map(g => `${f}: ${g}`));

test("Alle bøker i bok/ er i det krypterte formatet", () => {
  const boker = repofiler(ROT).filter(f => /^bok\/.*\.bin$/.test(f));
  assert.ok(boker.length > 0, "fann ingen bøker å kontrollere");
  for (const f of boker) {
    const b = readFileSync(join(ROT, f));
    assert.equal(b.subarray(0, 4).toString("latin1"), "RSB1", `${f} startar ikkje med RSB1`);
    assert.ok(b.length > 32, `${f} er for kort til å vere ei kryptert bok`);
  }
});

test("Repoet har ingen boknøkkel eller ukryptert bok", () => {
  assert.ok(repofiler(ROT).includes("index.html"), "leitinga må sjå filene i repoet");
  assert.deepEqual(leit(ROT), []);
});

test("Leitinga fangar nøklar og bøker som blir lagde inn ved eit uhell", t => {
  const rot = mappe(t), k = nyNokkel(), bok = nyBok(), nakenK = k.slice(0, -1);
  const FARLEG = {
    "bok/prove.json": JSON.stringify(bok),
    "bok/prove.bin": JSON.stringify(bok), // ukryptert bok med feil etternamn
    "bok/prove.txt": "oppdikta boktekst",
    "kopi/data.json": JSON.stringify(bok, null, 2),
    "fag/prove.js": `window.BOK = ${JSON.stringify(bok)};`,
    "windows.json": Buffer.from("\uFEFF" + JSON.stringify(bok), "utf16le"),
    "utkast.pdf": "oppdikta",
    "boknokkel.json": "{}",
    "a.json": JSON.stringify({ k }),
    "b.json": JSON.stringify({ k: nakenK }, null, 2),
    "c.js": `const k = '${nakenK}';`,
    "notat.md": `Nøkkelen er ${k} og skal ikkje stå her.`,
    "d.txt": nakenK + "\n",
    "e.dat": Buffer.concat([Buffer.from([0]), randomBytes(31)]),
  };
  const GREITT = {
    "les.md": "Bruk {\"k\":\"<32 byte, base64>\"}. Boka har kapitler.",
    "sum.html": `<script integrity="sha256-${k}"></script>`,
    "kort.json": JSON.stringify({ k: nyNokkel(31), kap: [{ nr: 1 }] }),
    "lang.json": JSON.stringify({ k: nyNokkel(33) }),
    "bok/ekte.bin": lagBin(mappe(t), bok, k),
  };
  for (const [f, data] of Object.entries({ ...FARLEG, ...GREITT })) {
    mkdirSync(dirname(join(rot, f)), { recursive: true });
    writeFileSync(join(rot, f), data);
  }
  writeFileSync(join(rot, ".gitignore"), "bok/*.json\n");
  const git = (...a) => execFileSync("git", ["-C", rot, ...a], { stdio: "pipe" });
  git("init", "-q");
  const treff = () => [...new Set(leit(rot).map(x => x.split(": ")[0]))].sort();
  const alle = Object.keys(FARLEG).sort();
  assert.deepEqual(treff(), alle.filter(f => f !== "bok/prove.json"), "ei ignorert fil er ikkje i repoet");
  git("add", "-f", "bok/prove.json");
  assert.deepEqual(treff(), alle, "ei ignorert fil som er tvinga inn, må fangast");
});
